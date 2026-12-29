"""Tests de entrega de documentos, con PostgreSQL y ficheros temporales."""

import time
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import psycopg
import pytest
from psycopg.rows import dict_row

from app import almacenamiento
from app.db import obtener_conexion
from app.main import app
from tests.conftest import PREFIJO, conectar

PDF = b"%PDF-1.4 documento de prueba"


@pytest.fixture
def entrega(cliente):
    """Una tarea de subir en curso y otra posterior pendiente, sin datos reales."""
    with conectar() as db:
        fase_id = db.execute(
            "INSERT INTO fase (nombre) VALUES (%s) RETURNING id",
            (PREFIJO + "Entrega",),
        ).fetchone()[0]
        perfil_id, *datos = db.execute(
            "INSERT INTO perfil (nombre, programa_id, pais_origen_id, pais_destino_id)"
            " SELECT %s, programa_id, pais_origen_id, pais_destino_id FROM perfil"
            " WHERE nombre = 'Crèche · España → Irlanda'"
            " RETURNING id, programa_id, pais_origen_id, pais_destino_id",
            (PREFIJO + "Entrega",),
        ).fetchone()
        db.execute(
            "INSERT INTO perfil_fase (perfil_id, fase_id, orden) VALUES (%s, %s, 1)",
            (perfil_id, fase_id),
        )
        cliente_id = db.execute(
            "INSERT INTO cliente (programa_id, pais_origen_id, pais_destino_id)"
            " VALUES (%s, %s, %s) RETURNING id",
            datos,
        ).fetchone()[0]
        asignacion_id = db.execute(
            "INSERT INTO asignacion (cliente_id, perfil_id, fecha_inicio)"
            " VALUES (%s, %s, current_date - 10) RETURNING id",
            (cliente_id, perfil_id),
        ).fetchone()[0]
        db.execute(
            "INSERT INTO asignacion_fase (asignacion_id, fase_id, orden)"
            " VALUES (%s, %s, 1)",
            (asignacion_id, fase_id),
        )
        tareas = []
        pasos = []
        for orden, tipo in enumerate(("subir", "marcar"), start=1):
            paso_id = db.execute(
                "INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de)"
                " VALUES (%s, %s, %s, %s, 'profe') RETURNING id",
                (fase_id, orden, PREFIJO + tipo, tipo),
            ).fetchone()[0]
            pasos.append(paso_id)
            tareas.append(
                db.execute(
                    "INSERT INTO tarea_cliente"
                    " (asignacion_id, paso_id, estado, fecha_inicio)"
                    " VALUES (%s, %s, %s, %s) RETURNING id",
                    (
                        asignacion_id,
                        paso_id,
                        "en_curso" if orden == 1 else "pendiente",
                        db.execute("SELECT current_date - 10").fetchone()[0]
                        if orden == 1
                        else None,
                    ),
                ).fetchone()[0]
            )
    try:
        yield SimpleNamespace(
            api=cliente,
            cliente_id=cliente_id,
            asignacion_id=asignacion_id,
            tarea_id=tareas[0],
            paso_id=pasos[0],
        )
    finally:
        # La fixture cliente borra después el perfil, los pasos y la fase.
        with conectar() as db:
            db.execute("DELETE FROM asignacion WHERE id = %s", (asignacion_id,))
            db.execute("DELETE FROM cliente WHERE id = %s", (cliente_id,))


def subir(entrega, nombre="título.pdf", datos=PDF, mime="application/pdf"):
    return entrega.api.post(
        f"/api/tareas/{entrega.tarea_id}/documentos",
        files={"fichero": (nombre, datos, mime)},
    )


def documentos(entrega):
    with conectar() as db:
        db.row_factory = dict_row
        return db.execute(
            "SELECT * FROM documento WHERE cliente_id = %s ORDER BY id",
            (entrega.cliente_id,),
        ).fetchall()


def tareas(entrega):
    with conectar() as db:
        return db.execute(
            "SELECT * FROM tarea_cliente WHERE asignacion_id = %s ORDER BY id",
            (entrega.asignacion_id,),
        ).fetchall()


@pytest.mark.parametrize(
    ("nombre", "mime"),
    [
        ("título.pdf", "application/pdf"),
        ("titulo.doc", "application/msword"),
        (
            "titulo.docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
        ("titulo.png", "image/png"),
        ("titulo.jpg", "image/jpeg"),
    ],
)
def test_entregar_guarda_fichero_y_metadatos_sin_avanzar(entrega, nombre, mime):
    antes = tareas(entrega)
    respuesta = subir(entrega, nombre=nombre, mime=mime)
    assert respuesta.status_code == 201
    documento = respuesta.json()
    assert documento["cliente_id"] == entrega.cliente_id
    assert documento["tarea_cliente_id"] == entrega.tarea_id
    assert documento["nombre_original"] == nombre
    assert documento["tipo_mime"] == mime
    assert documento["tamano_bytes"] == len(PDF)
    assert documento["estado"] == "pendiente"
    assert documento["subido_en"]
    assert documento["comentario_revision"] is None
    assert documento["revisado_por"] is None
    assert documento["revisado_en"] is None
    assert "ruta_bucket" not in documento
    (guardado,) = documentos(entrega)
    assert guardado["id"] == documento["id"]
    assert guardado["ruta_bucket"].startswith("documentos/")
    assert nombre not in guardado["ruta_bucket"]
    assert almacenamiento.abrir(guardado["ruta_bucket"]).read_bytes() == PDF
    assert tareas(entrega) == antes


def test_la_clienta_se_obtiene_de_la_asignacion(entrega):
    respuesta = entrega.api.post(
        f"/api/tareas/{entrega.tarea_id}/documentos",
        data={"cliente_id": "0"},
        files={"fichero": ("a.pdf", PDF, "application/pdf")},
    )
    assert respuesta.status_code == 201
    assert respuesta.json()["cliente_id"] == entrega.cliente_id
    (guardado,) = documentos(entrega)
    assert guardado["cliente_id"] == entrega.cliente_id


@pytest.mark.parametrize("tipo", ["ver", "marcar"])
def test_solo_tipo_subir(entrega, tmp_path, tipo):
    with conectar() as db:
        db.execute("UPDATE paso SET tipo = %s WHERE id = %s", (tipo, entrega.paso_id))
    respuesta = subir(entrega)
    assert respuesta.status_code == 409
    assert (
        respuesta.json()["detail"] == "Solo las tareas de tipo subir admiten entregas."
    )
    assert documentos(entrega) == []
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize("estado", ["pendiente", "hecha", "omitida"])
def test_entrega_segun_estado_de_la_tarea(entrega, tmp_path, estado):
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = %s,"
            " fecha_fin = CASE WHEN %s = 'hecha' THEN current_date END WHERE id = %s",
            (estado, estado, entrega.tarea_id),
        )
    antes = tareas(entrega)
    respuesta = subir(entrega)
    if estado == "pendiente":
        assert respuesta.status_code == 201
        assert documentos(entrega)[0]["estado"] == "pendiente"
        assert len(list(tmp_path.rglob("*.pdf"))) == 1
    else:
        assert respuesta.status_code == 409
        assert respuesta.json()["detail"] == (
            "Solo se pueden entregar documentos a tareas pendientes o en curso."
        )
        assert documentos(entrega) == []
        assert list(tmp_path.iterdir()) == []
    assert tareas(entrega) == antes


def test_no_admite_asignacion_cerrada(entrega, tmp_path):
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (entrega.asignacion_id,),
        )
    respuesta = subir(entrega)
    assert respuesta.status_code == 409
    assert (
        respuesta.json()["detail"] == "El recorrido está cerrado y no admite entregas."
    )
    assert documentos(entrega) == []
    assert list(tmp_path.iterdir()) == []


def test_no_admite_otro_pendiente(entrega, tmp_path):
    assert subir(entrega).status_code == 201
    anteriores = documentos(entrega)
    respuesta = subir(entrega, datos=b"%PDF otra entrega")
    assert respuesta.status_code == 409
    assert (
        respuesta.json()["detail"]
        == "La tarea ya tiene un documento pendiente de revisión."
    )
    assert documentos(entrega) == anteriores
    assert len(list(tmp_path.rglob("*.pdf"))) == 1


def test_entrega_tras_rechazo_conserva_el_intento_y_su_fichero(entrega, tmp_path):
    assert subir(entrega).status_code == 201
    with conectar() as db:
        # Simula una revisión previa; su endpoint pertenece al siguiente incremento.
        db.execute(
            "UPDATE documento SET estado = 'rechazado', comentario_revision = 'Ilegible',"
            " revisado_en = now(), revisado_por ="
            " (SELECT id FROM usuario WHERE rol = 'admin' ORDER BY id LIMIT 1)"
            " WHERE tarea_cliente_id = %s",
            (entrega.tarea_id,),
        )
    (anterior,) = documentos(entrega)
    datos = b"%PDF-1.4 corregido"
    respuesta = subir(entrega, datos=datos)
    assert respuesta.status_code == 201
    conservado, nuevo = documentos(entrega)
    assert conservado == anterior
    assert nuevo["id"] != anterior["id"]
    assert nuevo["estado"] == "pendiente"
    assert nuevo["ruta_bucket"] != anterior["ruta_bucket"]
    assert almacenamiento.abrir(anterior["ruta_bucket"]).read_bytes() == PDF
    assert almacenamiento.abrir(nuevo["ruta_bucket"]).read_bytes() == datos
    assert len(list(tmp_path.rglob("*.pdf"))) == 2


def test_tarea_inexistente(cliente, tmp_path):
    respuesta = cliente.post(
        "/api/tareas/0/documentos", files={"fichero": ("a.pdf", PDF, "application/pdf")}
    )
    assert respuesta.status_code == 404
    assert respuesta.json()["detail"] == "No se encontró la tarea."
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize("tarea_id", ["abc", "1.5"])
def test_id_no_valido(cliente, tarea_id):
    respuesta = cliente.post(
        f"/api/tareas/{tarea_id}/documentos",
        files={"fichero": ("a.pdf", PDF, "application/pdf")},
    )
    assert respuesta.status_code == 422


def test_fichero_obligatorio(entrega):
    respuesta = entrega.api.post(f"/api/tareas/{entrega.tarea_id}/documentos")
    assert respuesta.status_code == 422
    assert documentos(entrega) == []


@pytest.mark.parametrize("nombre", ["", "   "])
def test_nombre_vacio(entrega, tmp_path, nombre):
    respuesta = subir(entrega, nombre=nombre)
    assert respuesta.status_code == 422
    assert documentos(entrega) == []
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize("mime", ["application/x-msdownload", "video/mp4"])
def test_formato_no_permitido(entrega, tmp_path, mime):
    respuesta = subir(entrega, mime=mime)
    assert respuesta.status_code == 415
    assert "Formato no permitido" in respuesta.json()["detail"]
    assert documentos(entrega) == []
    assert list(tmp_path.iterdir()) == []


def test_fichero_vacio_no_deja_restos(entrega, tmp_path):
    respuesta = subir(entrega, datos=b"")
    assert respuesta.status_code == 422
    assert respuesta.json()["detail"] == "El fichero está vacío."
    assert documentos(entrega) == []
    assert list(tmp_path.rglob("*.pdf")) == []


@pytest.mark.parametrize(("extra", "codigo"), [(0, 201), (1, 413)])
def test_limite_de_tamano(entrega, tmp_path, monkeypatch, extra, codigo):
    monkeypatch.setenv("MAXIMO_SUBIDA_MB", "1")
    respuesta = subir(entrega, datos=b"x" * (1024 * 1024 + extra))
    assert respuesta.status_code == codigo
    if extra:
        assert respuesta.json()["detail"] == "El fichero supera el máximo de 1 MB."
        assert documentos(entrega) == []
        assert list(tmp_path.rglob("*.pdf")) == []
    else:
        assert respuesta.json()["tamano_bytes"] == 1024 * 1024


@pytest.mark.parametrize("momento", ["insertar", "confirmar"])
def test_fallo_de_postgres_borra_el_fichero_y_revierte_la_entrega(
    entrega, tmp_path, momento
):
    antes = tareas(entrega)
    with conectar() as db:
        db.row_factory = dict_row
        # Una FK diferida permite provocar un fallo real en COMMIT, después
        # de que el INSERT del documento haya terminado correctamente.
        db.execute(
            "CREATE TEMP TABLE fallo_confirmacion"
            " (id integer PRIMARY KEY, anterior integer REFERENCES fallo_confirmacion(id)"
            " DEFERRABLE INITIALLY DEFERRED)"
        )
        db.commit()

        class ConexionConFallo:
            def transaction(self):
                return db.transaction()

            def execute(self, consulta, parametros=None):
                if "INSERT INTO documento" in consulta and momento == "insertar":
                    db.execute("SELECT 1 / 0")
                resultado = db.execute(consulta, parametros)
                if "INSERT INTO documento" in consulta and momento == "confirmar":
                    db.execute("INSERT INTO fallo_confirmacion VALUES (1, 2)")
                return resultado

        def conexion_con_fallo():
            yield ConexionConFallo()

        app.dependency_overrides[obtener_conexion] = conexion_con_fallo
        try:
            error = (
                psycopg.errors.DivisionByZero
                if momento == "insertar"
                else psycopg.errors.ForeignKeyViolation
            )
            with pytest.raises(error):
                subir(entrega)
        finally:
            app.dependency_overrides.pop(obtener_conexion)
    assert documentos(entrega) == []
    assert list(tmp_path.rglob("*.pdf")) == []
    assert tareas(entrega) == antes


@pytest.mark.parametrize("estado", ["pendiente", "en_curso"])
def test_dos_entregas_simultaneas_crean_un_solo_pendiente(entrega, tmp_path, estado):
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = %s,"
            " fecha_inicio = CASE WHEN %s = 'en_curso' THEN fecha_inicio END WHERE id = %s",
            (estado, estado, entrega.tarea_id),
        )
    conexiones = []

    def conexion_identificada():
        with conectar() as db:
            db.row_factory = dict_row
            conexiones.append(db.info.backend_pid)
            yield db

    app.dependency_overrides[obtener_conexion] = conexion_identificada
    try:
        with ThreadPoolExecutor(max_workers=2) as hilos, conectar() as db:
            db.execute(
                "SELECT id FROM asignacion WHERE id = %s FOR UPDATE",
                (entrega.asignacion_id,),
            )
            peticiones = [hilos.submit(subir, entrega) for _ in range(2)]
            esperando = 0
            limite = time.monotonic() + 10
            while esperando < 2 and time.monotonic() < limite:
                time.sleep(0.05)
                esperando = db.execute(
                    "SELECT count(DISTINCT pid) FROM pg_locks"
                    " WHERE NOT granted AND pid = ANY(%s)",
                    (list(conexiones),),
                ).fetchone()[0]
            db.commit()
            assert esperando == 2
            respuestas = [p.result(timeout=10) for p in peticiones]
    finally:
        app.dependency_overrides.pop(obtener_conexion)
    assert sorted(r.status_code for r in respuestas) == [201, 409]
    (guardado,) = documentos(entrega)
    assert guardado["estado"] == "pendiente"
    assert almacenamiento.abrir(guardado["ruta_bucket"]).read_bytes() == PDF
    assert len(list(tmp_path.rglob("*.pdf"))) == 1
