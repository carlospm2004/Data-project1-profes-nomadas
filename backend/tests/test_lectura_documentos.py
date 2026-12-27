"""Listado, historial y descarga de entregas mediante la API."""

from datetime import datetime
from urllib.parse import unquote

import pytest

from app import almacenamiento
from tests import test_documentos as datos_documentos
from tests.conftest import conectar
from tests.test_documentos import documentos, subir, tareas
from tests.test_revision_documentos import revisar

entrega = datos_documentos.entrega


def listar(entrega, **parametros):
    return entrega.api.get("/api/documentos", params=parametros)


def historial(entrega):
    return entrega.api.get(f"/api/tareas/{entrega.tarea_id}/documentos")


def test_cola_identifica_clienta_tarea_fase_y_documento(entrega):
    with conectar() as db:
        db.execute(
            "INSERT INTO cliente_contacto (cliente_id, nombre, apellidos, email)"
            " VALUES (%s, '[test] Ada', 'Inventada', %s)",
            (entrega.cliente_id, f"test-doc-{entrega.cliente_id}@example.test"),
        )
    nuevo = subir(entrega).json()
    respuesta = listar(entrega, estado="pendiente")
    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-store"
    documento = next(d for d in respuesta.json() if d["id"] == nuevo["id"])
    assert documento["cliente_id"] == entrega.cliente_id
    assert documento["cliente_nombre"] == "[test] Ada"
    assert documento["cliente_apellidos"] == "Inventada"
    assert documento["tarea_cliente_id"] == entrega.tarea_id
    assert documento["tarea_nombre"] == "[test] subir"
    assert documento["fase_nombre"] == "[test] Entrega"
    assert documento["programa"] == "crèche"
    assert documento["pais_origen"] == "España"
    assert documento["pais_destino"] == "Irlanda"
    assert documento["asignacion_id"] == entrega.asignacion_id
    assert documento["asignacion_cerrada"] is False
    assert documento["nombre_original"] == nuevo["nombre_original"]
    assert documento["subido_en"] == nuevo["subido_en"]
    assert documento["revisor_nombre"] is None
    assert "ruta_bucket" not in documento
    assert "email" not in documento
    assert "telefono" not in documento


def test_cola_ordena_por_antiguedad_y_solo_pendientes(entrega):
    nuevo = subir(entrega).json()["id"]
    respuesta = listar(entrega, estado="pendiente")
    assert respuesta.status_code == 200
    filas = respuesta.json()
    assert nuevo in [d["id"] for d in filas]
    assert all(d["estado"] == "pendiente" for d in filas)
    orden = [(datetime.fromisoformat(d["subido_en"]), d["id"]) for d in filas]
    assert orden == sorted(orden)


@pytest.mark.parametrize("estado", ["aceptado", "rechazado"])
def test_filtro_por_estado_y_listado_sin_filtro(entrega, estado):
    nuevo = subir(entrega).json()["id"]
    assert (
        revisar(entrega, nuevo, estado, comentario_revision="Revisado").status_code
        == 200
    )
    respuesta = listar(entrega, estado=estado)
    assert respuesta.status_code == 200
    assert all(d["estado"] == estado for d in respuesta.json())
    documento = next(d for d in respuesta.json() if d["id"] == nuevo)
    assert documento["revisor_nombre"] == "Laura"
    assert documento["comentario_revision"] == "Revisado"
    assert nuevo not in [d["id"] for d in listar(entrega, estado="pendiente").json()]
    assert nuevo in [d["id"] for d in listar(entrega).json()]


@pytest.mark.parametrize("estado", ["inventado", "pendiente' OR 1=1 --"])
def test_filtro_no_valido(entrega, estado):
    assert listar(entrega, estado=estado).status_code == 422


def test_cerradas_fuera_de_la_cola_pero_disponibles_en_historial(entrega):
    nuevo = subir(entrega).json()["id"]
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (entrega.asignacion_id,),
        )
    assert nuevo not in [d["id"] for d in listar(entrega, estado="pendiente").json()]
    documento = next(d for d in listar(entrega).json() if d["id"] == nuevo)
    assert documento["asignacion_cerrada"] is True
    assert [d["id"] for d in historial(entrega).json()] == [nuevo]
    assert entrega.api.get(f"/api/documentos/{nuevo}/fichero").status_code == 200


def test_clienta_sin_contacto_no_hace_desaparecer_la_entrega(entrega):
    nuevo = subir(entrega).json()["id"]
    documento = next(
        d for d in listar(entrega, estado="pendiente").json() if d["id"] == nuevo
    )
    assert documento["cliente_nombre"] is None
    assert documento["cliente_apellidos"] is None


def test_documento_sin_tarea_no_se_ofrece_para_revision(entrega):
    nuevo = subir(entrega).json()["id"]
    with conectar() as db:
        db.execute(
            "UPDATE documento SET tarea_cliente_id = NULL WHERE id = %s", (nuevo,)
        )
    assert nuevo not in [d["id"] for d in listar(entrega, estado="pendiente").json()]
    documento = next(d for d in listar(entrega).json() if d["id"] == nuevo)
    assert documento["tarea_cliente_id"] is None
    assert documento["tarea_nombre"] is None
    assert documento["fase_nombre"] is None
    assert documento["asignacion_id"] is None
    assert documento["asignacion_cerrada"] is None


def test_historial_vacio_de_tarea_existente(entrega):
    respuesta = historial(entrega)
    assert respuesta.status_code == 200
    assert respuesta.json() == []
    assert respuesta.headers["cache-control"] == "no-store"


def test_historial_incluye_intentos_comentarios_revisor_y_ficheros(entrega):
    primero = subir(entrega, nombre="rechazado.pdf").json()["id"]
    assert (
        revisar(
            entrega, primero, "rechazado", comentario_revision="Falta la firma"
        ).status_code
        == 200
    )
    original = documentos(entrega)[0]
    corregido = b"%PDF-1.4 firmado"
    segundo = subir(entrega, nombre="firmado.pdf", datos=corregido).json()["id"]
    assert revisar(entrega, segundo).status_code == 200
    # Mismo instante para probar el desempate determinista por id.
    with conectar() as db:
        db.execute(
            "UPDATE documento SET subido_en = now() WHERE tarea_cliente_id = %s",
            (entrega.tarea_id,),
        )
    antes = tareas(entrega)
    respuesta = historial(entrega)
    assert respuesta.status_code == 200
    rechazado, aceptado = respuesta.json()
    assert [rechazado["id"], aceptado["id"]] == [primero, segundo]
    assert rechazado["estado"] == "rechazado"
    assert rechazado["comentario_revision"] == "Falta la firma"
    assert rechazado["revisado_por"] == original["revisado_por"]
    assert datetime.fromisoformat(rechazado["revisado_en"]) == original["revisado_en"]
    assert rechazado["revisor_nombre"] == "Laura"
    assert aceptado["estado"] == "aceptado"
    assert aceptado["revisor_nombre"] == "Laura"
    assert all("ruta_bucket" not in d for d in respuesta.json())
    assert (
        entrega.api.get(f"/api/documentos/{primero}/fichero").content
        == datos_documentos.PDF
    )
    assert entrega.api.get(f"/api/documentos/{segundo}/fichero").content == corregido
    assert tareas(entrega) == antes


def test_historial_no_mezcla_otras_tareas(entrega):
    nuevo = subir(entrega).json()["id"]
    with conectar() as db:
        otra = db.execute(
            "SELECT id FROM tarea_cliente WHERE asignacion_id = %s AND id <> %s",
            (entrega.asignacion_id, entrega.tarea_id),
        ).fetchone()[0]
    respuesta = entrega.api.get(f"/api/tareas/{otra}/documentos")
    assert respuesta.status_code == 200
    assert respuesta.json() == []
    assert [d["id"] for d in historial(entrega).json()] == [nuevo]


def test_historial_de_tarea_inexistente(entrega):
    respuesta = entrega.api.get("/api/tareas/0/documentos")
    assert respuesta.status_code == 404
    assert respuesta.json()["detail"] == "No se encontró la tarea."


@pytest.mark.parametrize(
    "ruta", ["/api/tareas/abc/documentos", "/api/documentos/abc/fichero"]
)
def test_identificador_de_lectura_no_valido(entrega, ruta):
    assert entrega.api.get(ruta).status_code == 422


@pytest.mark.parametrize("nombre", ["guia.pdf", "título con espacios.pdf"])
def test_descarga_usa_nombre_original_y_no_expone_la_ruta(entrega, nombre):
    nuevo = subir(entrega, nombre=nombre).json()["id"]
    respuesta = entrega.api.get(f"/api/documentos/{nuevo}/fichero")
    assert respuesta.status_code == 200
    assert respuesta.content == datos_documentos.PDF
    assert respuesta.headers["content-type"] == "application/pdf"
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.headers["x-content-type-options"] == "nosniff"
    disposicion = respuesta.headers["content-disposition"]
    assert disposicion.startswith("attachment;")
    if "filename*=" in disposicion:
        assert unquote(disposicion.split("''", 1)[1]) == nombre
    else:
        assert f'filename="{nombre}"' in disposicion
    assert documentos(entrega)[0]["ruta_bucket"] not in disposicion


def test_descarga_de_documento_inexistente(entrega):
    respuesta = entrega.api.get("/api/documentos/0/fichero")
    assert respuesta.status_code == 404
    assert respuesta.json()["detail"] == "No se encontró el documento."


def test_fichero_ausente_no_borra_el_historial(entrega):
    nuevo = subir(entrega).json()["id"]
    antes = documentos(entrega)
    almacenamiento.borrar(antes[0]["ruta_bucket"])
    respuesta = entrega.api.get(f"/api/documentos/{nuevo}/fichero")
    assert respuesta.status_code == 404
    assert respuesta.json()["detail"] == "El fichero no está disponible."
    assert documentos(entrega) == antes
    assert historial(entrega).json()[0]["id"] == nuevo


@pytest.mark.parametrize(
    "clave",
    [
        "../privado.pdf",
        "/etc/passwd",
        "documentos/../../privado.pdf",
        "C:\\Windows\\win.ini",
    ],
)
def test_clave_interna_peligrosa_no_permite_leer_fuera(entrega, clave):
    nuevo = subir(entrega).json()["id"]
    with conectar() as db:
        db.execute(
            "UPDATE documento SET ruta_bucket = %s WHERE id = %s", (clave, nuevo)
        )
    respuesta = entrega.api.get(f"/api/documentos/{nuevo}/fichero")
    assert respuesta.status_code == 404
    assert clave not in respuesta.text
    assert respuesta.json()["detail"] == "El fichero no está disponible."


def test_enlace_simbolico_fuera_del_almacen_no_se_descarga(
    entrega, tmp_path, monkeypatch
):
    nuevo = subir(entrega).json()["id"]
    privado = tmp_path / "privado.pdf"
    privado.write_bytes(b"Datos privados inventados")
    raiz = tmp_path / "almacen"
    enlace = raiz / "documentos" / "enlace.pdf"
    enlace.parent.mkdir(parents=True)
    try:
        enlace.symlink_to(privado)
    except (OSError, NotImplementedError):
        pytest.skip("El sistema no permite crear enlaces simbólicos en esta carpeta.")
    monkeypatch.setenv("ALMACENAMIENTO_DIR", str(raiz))
    with conectar() as db:
        db.execute(
            "UPDATE documento SET ruta_bucket = 'documentos/enlace.pdf' WHERE id = %s",
            (nuevo,),
        )
    respuesta = entrega.api.get(f"/api/documentos/{nuevo}/fichero")
    assert respuesta.status_code == 404
    assert "Datos privados inventados" not in respuesta.text


def test_error_de_acceso_a_almacenamiento_no_expone_rutas(entrega, monkeypatch):
    nuevo = subir(entrega).json()["id"]

    def sin_acceso(clave):
        raise PermissionError("Ruta interna que no debe exponerse")

    monkeypatch.setattr(almacenamiento, "abrir", sin_acceso)
    respuesta = entrega.api.get(f"/api/documentos/{nuevo}/fichero")
    assert respuesta.status_code == 404
    assert "Ruta interna" not in respuesta.text
