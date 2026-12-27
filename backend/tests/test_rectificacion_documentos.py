"""Rectificar conserva entregas y usa el retroceso y sus protecciones existentes."""

from datetime import datetime

import pytest

from app import almacenamiento
from app.main import app
from app.usuarios import obtener_admin_provisional
from tests import test_documentos as datos_documentos
from tests import test_tareas as datos_tareas
from tests.conftest import conectar
from tests.test_documentos import documentos, subir, tareas
from tests.test_entregas_anticipadas import documental
from tests.test_protecciones_documentos import preparar_entrega
from tests.test_revision_documentos import revisar, simultaneas

entrega = datos_documentos.entrega
recorrido = datos_tareas.recorrido


@pytest.fixture
def aceptado(entrega):
    documento = subir(entrega).json()["id"]
    respuesta = revisar(entrega, documento, comentario_revision="Aceptación de prueba")
    assert respuesta.status_code == 200
    assert respuesta.json()["tarea"]["estado"] == "hecha"
    return documento


def test_rectificar_conserva_fichero_y_solo_la_ultima_revision(entrega, aceptado):
    original = documentos(entrega)[0]
    inicio = tareas(entrega)[0][4]
    ruta = almacenamiento.abrir(original["ruta_bucket"])
    contenido = ruta.read_bytes()
    respuesta = revisar(
        entrega, aceptado, "rechazado", comentario_revision="  Error al aceptar  "
    )
    assert respuesta.status_code == 200
    resultado = respuesta.json()
    assert resultado["estado"] == "rechazado"
    assert resultado["comentario_revision"] == "Error al aceptar"
    assert resultado["revisado_por"] == 1
    assert datetime.fromisoformat(resultado["revisado_en"]) > original["revisado_en"]
    assert resultado["tarea"]["estado"] == "en_curso"
    assert resultado["tarea"]["fecha_fin"] is None
    assert resultado["tarea"]["fecha_registro"] is None
    assert resultado["tarea"]["posteriores_afectadas"] == []
    primera, siguiente = tareas(entrega)
    assert primera[3:] == ("en_curso", inicio, None, None)
    assert siguiente[3:] == ("pendiente", None, None, None)
    guardado = documentos(entrega)[0]
    assert guardado["revisado_en"] > original["revisado_en"]
    for campo in (
        "id",
        "cliente_id",
        "tarea_cliente_id",
        "ruta_bucket",
        "nombre_original",
        "subido_en",
        "tipo_mime",
        "tamano_bytes",
    ):
        assert guardado[campo] == original[campo]
    assert ruta.read_bytes() == contenido
    historial = entrega.api.get(f"/api/tareas/{entrega.tarea_id}/documentos").json()
    assert (
        len(historial) == 1
        and historial[0]["comentario_revision"] == "Error al aceptar"
    )
    nueva = subir(entrega, nombre="rectificado.pdf")
    assert nueva.status_code == 201 and nueva.json()["id"] != aceptado
    assert documentos(entrega)[0] == guardado
    assert revisar(entrega, nueva.json()["id"]).status_code == 200
    assert [d["estado"] for d in documentos(entrega)] == ["rechazado", "aceptado"]
    assert entrega.api.get(f"/api/documentos/{aceptado}/fichero").content == contenido


@pytest.mark.parametrize("motivo", [None, "", "  ", "No\x00válido"])
def test_rectificacion_exige_motivo_valido(entrega, aceptado, motivo):
    antes, historial = tareas(entrega), documentos(entrega)
    assert (
        revisar(entrega, aceptado, "rechazado", comentario_revision=motivo).status_code
        == 422
    )
    assert tareas(entrega) == antes and documentos(entrega) == historial


@pytest.mark.parametrize("estado", ["pendiente", "en_curso", "omitida"])
def test_rectificacion_exige_tarea_hecha(entrega, aceptado, estado):
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = %s, fecha_fin = NULL, fecha_registro = NULL WHERE id = %s",
            (estado, entrega.tarea_id),
        )
    antes, historial = tareas(entrega), documentos(entrega)
    assert (
        revisar(entrega, aceptado, "rechazado", comentario_revision="Error").status_code
        == 409
    )
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_rectificacion_no_se_admite_en_asignacion_cerrada(entrega, aceptado):
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (entrega.asignacion_id,),
        )
    antes, historial = tareas(entrega), documentos(entrega)
    assert (
        revisar(entrega, aceptado, "rechazado", comentario_revision="Error").status_code
        == 409
    )
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_rectificacion_valida_el_revisor_del_backend(entrega, aceptado):
    antes, historial = tareas(entrega), documentos(entrega)
    app.dependency_overrides[obtener_admin_provisional] = lambda: 0
    try:
        assert (
            revisar(
                entrega, aceptado, "rechazado", comentario_revision="Error"
            ).status_code
            == 503
        )
    finally:
        app.dependency_overrides.pop(obtener_admin_provisional)
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_no_reabrir_si_quedaria_otro_documento_aceptado(entrega, aceptado):
    # Datos heredados incoherentes, que la API de entrega no puede generar.
    with conectar() as db:
        db.execute(
            "INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket, nombre_original, tipo_mime, tamano_bytes, estado, revisado_por, revisado_en)"
            " SELECT cliente_id, tarea_cliente_id, ruta_bucket, nombre_original, tipo_mime, tamano_bytes, estado, revisado_por, revisado_en FROM documento WHERE id = %s",
            (aceptado,),
        )
    antes, historial = tareas(entrega), documentos(entrega)
    respuesta = revisar(entrega, aceptado, "rechazado", comentario_revision="Error")
    assert (
        respuesta.status_code == 409
        and "otro documento aceptado" in respuesta.json()["detail"]
    )
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_rectificar_aceptacion_anticipada_recoloca_segun_el_recorrido_actual(recorrido):
    entrega = documental(recorrido, "A2")
    documento = subir(entrega).json()["id"]
    assert revisar(entrega, documento).status_code == 200
    respuesta = revisar(entrega, documento, "rechazado", comentario_revision="Error")
    assert respuesta.status_code == 200
    assert respuesta.json()["tarea"]["estado"] == "pendiente"
    assert respuesta.json()["tarea"]["fecha_inicio"] is None
    assert datos_tareas.leer(recorrido) == {"A1": ("en_curso", -30, None)}
    assert subir(entrega).status_code == 201


def test_rectificar_bloqueante_conserva_posteriores_completadas_y_devuelve_avisos(
    recorrido,
):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    primero = preparar_entrega(recorrido, "A2")
    assert revisar(recorrido, primero).status_code == 200
    segundo = preparar_entrega(recorrido, "A3")
    assert revisar(recorrido, segundo).status_code == 200
    tercero = preparar_entrega(recorrido, "B1")
    assert revisar(recorrido, tercero).status_code == 200
    posteriores = documentos(recorrido)[1:]
    antes = tareas(recorrido)
    respuesta = revisar(recorrido, primero, "rechazado", comentario_revision="Error")
    assert respuesta.status_code == 200
    avisos = respuesta.json()["tarea"]["posteriores_afectadas"]
    assert [t["id"] for t in avisos] == [recorrido.ids["A3"], recorrido.ids["B1"]]
    assert all(t["estado"] == "hecha" for t in avisos)
    assert documentos(recorrido)[1:] == posteriores
    for nombre in ("A3", "B1"):
        assert next(
            t for t in tareas(recorrido) if t[0] == recorrido.ids[nombre]
        ) == next(t for t in antes if t[0] == recorrido.ids[nombre])
    resultado = datos_tareas.leer(recorrido)
    assert resultado["A2"] == ("en_curso", -20, None)
    assert "B2" not in resultado and "C1" not in resultado
    progreso = recorrido.api.get(
        f"/api/clientas/{recorrido.cliente_id}/progreso"
    ).json()
    assert any(
        a["tipo"] == "documento_rechazado" and a["tarea_id"] == recorrido.ids["A2"]
        for a in progreso["avisos"]
    )


def test_entrega_posterior_en_curso_protegida_revierte_la_rectificacion(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    documento = preparar_entrega(recorrido, "A2")
    assert revisar(recorrido, documento).status_code == 200
    preparar_entrega(recorrido, "A3")
    antes, historial = tareas(recorrido), documentos(recorrido)
    respuesta = revisar(recorrido, documento, "rechazado", comentario_revision="Error")
    assert (
        respuesta.status_code == 409
        and "documentos pendientes" in respuesta.json()["detail"]
    )
    assert tareas(recorrido) == antes and documentos(recorrido) == historial
    assert all(almacenamiento.abrir(d["ruta_bucket"]).is_file() for d in historial)


def test_posterior_pendiente_con_preentrega_no_impide_rectificar(recorrido):
    entrega = documental(recorrido, "A2")
    documento = subir(entrega).json()["id"]
    assert revisar(entrega, documento).status_code == 200
    posterior = preparar_entrega(recorrido, "A3")
    guardado = documentos(recorrido)[1]
    assert (
        revisar(
            entrega, documento, "rechazado", comentario_revision="Error"
        ).status_code
        == 200
    )
    assert documentos(recorrido)[1] == guardado
    assert datos_tareas.leer(recorrido) == {"A1": ("en_curso", -30, None)}
    assert revisar(recorrido, posterior).status_code == 409
    assert documentos(recorrido)[1] == guardado


def test_pendiente_en_fase_paralela_no_impide_rectificar(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.B_Y_C)
    documento = preparar_entrega(recorrido, "B1")
    assert revisar(recorrido, documento).status_code == 200
    preparar_entrega(recorrido, "C1")
    antes, historial = tareas(recorrido), documentos(recorrido)
    assert (
        revisar(
            recorrido, documento, "rechazado", comentario_revision="Error"
        ).status_code
        == 200
    )
    assert documentos(recorrido)[1] == historial[1]
    assert next(t for t in tareas(recorrido) if t[0] == recorrido.ids["C1"]) == next(
        t for t in antes if t[0] == recorrido.ids["C1"]
    )
    assert datos_tareas.leer(recorrido)["B1"] == ("en_curso", -10, None)


def test_dos_rectificaciones_solo_guardan_una(entrega, aceptado):
    respuestas = simultaneas(
        entrega,
        [
            lambda: revisar(
                entrega, aceptado, "rechazado", comentario_revision="Primera"
            ),
            lambda: revisar(
                entrega, aceptado, "rechazado", comentario_revision="Segunda"
            ),
        ],
    )
    assert sorted(r.status_code for r in respuestas) == [200, 409]
    ganadora = next(r.json() for r in respuestas if r.status_code == 200)
    assert (
        documentos(entrega)[0]["comentario_revision"] == ganadora["comentario_revision"]
    )
    assert tareas(entrega)[0][3] == "en_curso"


def test_rectificar_y_entregar_se_serializan_sin_perder_el_fichero(
    entrega, aceptado, tmp_path
):
    original = documentos(entrega)[0]
    rectificacion, nueva = simultaneas(
        entrega,
        [
            lambda: revisar(
                entrega, aceptado, "rechazado", comentario_revision="Error"
            ),
            lambda: subir(entrega),
        ],
    )
    assert rectificacion.status_code == 200 and nueva.status_code in (201, 409)
    assert documentos(entrega)[0]["estado"] == "rechazado"
    assert (
        almacenamiento.abrir(original["ruta_bucket"]).read_bytes()
        == datos_documentos.PDF
    )
    assert (
        len(documentos(entrega))
        == len(list(tmp_path.rglob("*.pdf")))
        == (2 if nueva.status_code == 201 else 1)
    )
