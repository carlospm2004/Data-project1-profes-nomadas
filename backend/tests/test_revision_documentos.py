"""Revisión atómica de documentos e integración con el recorrido."""

import time
from concurrent.futures import ThreadPoolExecutor

import psycopg
import pytest
from psycopg.rows import dict_row

from app import almacenamiento
from app.db import obtener_conexion
from app.main import app
from app.usuarios import obtener_admin_provisional
from tests import test_documentos as datos_documentos
from tests.conftest import conectar
from tests.test_documentos import documentos, subir, tareas

entrega = datos_documentos.entrega


@pytest.fixture
def documento(entrega):
    respuesta = subir(entrega)
    assert respuesta.status_code == 201
    return respuesta.json()["id"]


def revisar(entrega, documento_id, estado="aceptado", **campos):
    return entrega.api.patch(
        f"/api/documentos/{documento_id}", json={"estado": estado} | campos
    )


def test_aceptar_completa_y_empieza_el_siguiente(entrega, documento):
    antes = tareas(entrega)
    respuesta = revisar(entrega, documento, comentario_revision="  Correcto  ")
    assert respuesta.status_code == 200
    revisado = respuesta.json()
    assert revisado["estado"] == "aceptado"
    assert revisado["comentario_revision"] == "Correcto"
    assert revisado["revisado_por"] == 1
    assert revisado["revisado_en"] is not None
    assert "ruta_bucket" not in revisado
    with conectar() as db:
        hoy = db.execute("SELECT current_date").fetchone()[0]
    primera, siguiente = tareas(entrega)
    assert primera[3] == "hecha"
    assert primera[4] == antes[0][4]
    assert primera[5] == hoy
    (guardado,) = documentos(entrega)
    assert primera[6] == guardado["revisado_en"]
    assert siguiente[3:6] == ("en_curso", hoy, None)


@pytest.mark.parametrize("comentario", [None, "", "  "])
def test_aceptar_no_exige_comentario(entrega, documento, comentario):
    respuesta = revisar(entrega, documento, comentario_revision=comentario)
    assert respuesta.status_code == 200
    assert respuesta.json()["comentario_revision"] is None


def test_rechazar_conserva_tarea_fechas_y_fichero(entrega, documento):
    antes = tareas(entrega)
    (original,) = documentos(entrega)
    contenido = almacenamiento.abrir(original["ruta_bucket"]).read_bytes()
    respuesta = revisar(
        entrega, documento, "rechazado", comentario_revision="  Falta la firma  "
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["comentario_revision"] == "Falta la firma"
    assert respuesta.json()["revisado_por"] == 1
    assert respuesta.json()["revisado_en"] is not None
    assert tareas(entrega) == antes
    assert almacenamiento.abrir(original["ruta_bucket"]).read_bytes() == contenido


def test_entregar_rechazar_volver_a_entregar_y_aceptar(entrega, documento, tmp_path):
    assert (
        revisar(
            entrega, documento, "rechazado", comentario_revision="Ilegible"
        ).status_code
        == 200
    )
    (rechazado,) = documentos(entrega)
    nuevo = subir(entrega).json()["id"]
    assert revisar(entrega, nuevo).status_code == 200
    anterior, aceptado = documentos(entrega)
    assert anterior == rechazado
    assert aceptado["estado"] == "aceptado"
    assert tareas(entrega)[0][3] == "hecha"
    assert len(list(tmp_path.rglob("*.pdf"))) == 2
    assert subir(entrega).status_code == 409


@pytest.mark.parametrize(
    "datos",
    [
        {},
        {"estado": "pendiente"},
        {"estado": "inventado"},
        {"estado": "rechazado"},
        {"estado": "rechazado", "comentario_revision": None},
        {"estado": "rechazado", "comentario_revision": "   "},
        {"estado": "aceptado", "comentario_revision": 123},
        {"estado": "aceptado", "revisado_por": 2},
        {"estado": "aceptado", "revisado_en": "2026-01-01T00:00:00Z"},
        {"estado": "aceptado", "fecha": "2026-01-01"},
    ],
)
def test_revision_incorrecta_no_cambia_nada(entrega, documento, datos):
    anteriores, recorrido = documentos(entrega), tareas(entrega)
    respuesta = entrega.api.patch(f"/api/documentos/{documento}", json=datos)
    assert respuesta.status_code == 422
    assert documentos(entrega) == anteriores
    assert tareas(entrega) == recorrido


def test_documento_inexistente(entrega):
    assert revisar(entrega, 0).status_code == 404


def test_identificador_incorrecto(entrega):
    assert revisar(entrega, "abc").status_code == 422


@pytest.mark.parametrize("primera", ["aceptado", "rechazado"])
def test_no_se_revisa_dos_veces(entrega, documento, primera):
    assert (
        revisar(entrega, documento, primera, comentario_revision="Revisado").status_code
        == 200
    )
    antes, recorrido = documentos(entrega), tareas(entrega)
    respuesta = revisar(entrega, documento)
    assert respuesta.status_code == 409
    assert respuesta.json()["detail"] == (
        "Solo se revisan pendientes o se rectifica un aceptado a rechazado."
    )
    assert documentos(entrega) == antes
    assert tareas(entrega) == recorrido


@pytest.mark.parametrize("estado", ["aceptado", "rechazado"])
def test_no_se_revisa_en_asignacion_cerrada(entrega, documento, estado):
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (entrega.asignacion_id,),
        )
    antes, recorrido = documentos(entrega), tareas(entrega)
    respuesta = revisar(entrega, documento, estado, comentario_revision="Revisado")
    assert respuesta.status_code == 409
    assert "cerrado" in respuesta.json()["detail"]
    assert documentos(entrega) == antes
    assert tareas(entrega) == recorrido


@pytest.mark.parametrize("estado", ["pendiente", "hecha", "omitida"])
def test_revision_segun_estado_de_la_tarea(entrega, documento, estado):
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = %s,"
            " fecha_fin = CASE WHEN %s = 'hecha' THEN current_date END WHERE id = %s",
            (estado, estado, entrega.tarea_id),
        )
    antes = documentos(entrega)
    respuesta = revisar(entrega, documento)
    if estado == "pendiente":
        assert respuesta.status_code == 200
        assert documentos(entrega)[0]["estado"] == "aceptado"
        assert [t[3] for t in tareas(entrega)] == ["hecha", "en_curso"]
    else:
        assert respuesta.status_code == 409
        assert documentos(entrega) == antes


def test_revision_exige_tipo_subir(entrega, documento):
    with conectar() as db:
        db.execute("UPDATE paso SET tipo = 'marcar' WHERE id = %s", (entrega.paso_id,))
    assert revisar(entrega, documento).status_code == 409
    assert documentos(entrega)[0]["estado"] == "pendiente"


def test_documento_sin_tarea_no_se_revisa(entrega, documento):
    with conectar() as db:
        db.execute(
            "UPDATE documento SET tarea_cliente_id = NULL WHERE id = %s", (documento,)
        )
    respuesta = revisar(entrega, documento)
    assert respuesta.status_code == 409
    assert respuesta.json()["detail"] == "El documento no está asociado a una tarea."


@pytest.mark.parametrize(
    ("rol", "activo"), [("admin", True), ("admin", False), ("clienta", True)]
)
def test_dependencia_de_revisor_sustituible_y_validada(entrega, documento, rol, activo):
    with conectar() as db:
        admin = db.execute(
            "INSERT INTO usuario (auth_uid, rol, nombre, activo) VALUES (%s, %s, %s, %s)"
            " RETURNING id",
            (
                "test-revision",
                rol,
                "[test] Revisor" if rol == "admin" else None,
                activo,
            ),
        ).fetchone()[0]
    app.dependency_overrides[obtener_admin_provisional] = lambda: admin
    try:
        respuesta = revisar(entrega, documento)
        if rol == "admin" and activo:
            assert respuesta.status_code == 200
            assert respuesta.json()["revisado_por"] == admin
        else:
            assert respuesta.status_code == 503
            assert documentos(entrega)[0]["estado"] == "pendiente"
    finally:
        app.dependency_overrides.pop(obtener_admin_provisional)
        with conectar() as db:
            db.execute("DELETE FROM documento WHERE revisado_por = %s", (admin,))
            db.execute("DELETE FROM usuario WHERE id = %s", (admin,))


def test_revisor_inexistente_no_deja_revision(entrega, documento):
    app.dependency_overrides[obtener_admin_provisional] = lambda: 0
    try:
        assert revisar(entrega, documento).status_code == 503
        assert documentos(entrega)[0]["estado"] == "pendiente"
    finally:
        app.dependency_overrides.pop(obtener_admin_provisional)


@pytest.mark.parametrize("momento", ["documento", "tarea", "siguiente", "confirmar"])
@pytest.mark.parametrize("estado_tarea", ["pendiente", "en_curso"])
@pytest.mark.parametrize("rectificar", [False, True])
def test_fallo_revierte_revision_tarea_y_siguiente(
    entrega, documento, momento, estado_tarea, rectificar
):
    if estado_tarea == "pendiente":
        with conectar() as db:
            db.execute(
                "UPDATE tarea_cliente SET estado = 'pendiente', fecha_inicio = NULL WHERE id = %s",
                (entrega.tarea_id,),
            )
    if rectificar:
        assert revisar(entrega, documento).status_code == 200
    antes, recorrido = documentos(entrega), tareas(entrega)
    with conectar() as db:
        db.row_factory = dict_row
        db.execute(
            "CREATE TEMP TABLE fallo_revision"
            " (id integer PRIMARY KEY, anterior integer REFERENCES fallo_revision(id)"
            " DEFERRABLE INITIALLY DEFERRED)"
        )
        db.commit()

        class ConexionConFallo:
            cambios_tarea = 0

            def transaction(self):
                return db.transaction()

            def execute(self, consulta, parametros=None):
                if "UPDATE documento" in consulta and momento == "documento":
                    db.execute("SELECT 1 / 0")
                if "UPDATE tarea_cliente" in consulta:
                    self.cambios_tarea += 1
                    if (momento, self.cambios_tarea) in (
                        ("tarea", 1),
                        ("siguiente", 2),
                    ):
                        db.execute("SELECT 1 / 0")
                resultado = db.execute(consulta, parametros)
                if "UPDATE documento" in consulta and momento == "confirmar":
                    db.execute("INSERT INTO fallo_revision VALUES (1, 2)")
                return resultado

        def conexion_con_fallo():
            yield ConexionConFallo()

        app.dependency_overrides[obtener_conexion] = conexion_con_fallo
        try:
            error = (
                psycopg.errors.ForeignKeyViolation
                if momento == "confirmar"
                else psycopg.errors.DivisionByZero
            )
            with pytest.raises(error):
                revisar(
                    entrega,
                    documento,
                    "rechazado" if rectificar else "aceptado",
                    comentario_revision="Revisión de prueba",
                )
        finally:
            app.dependency_overrides.pop(obtener_conexion)
    assert documentos(entrega) == antes
    assert tareas(entrega) == recorrido
    assert almacenamiento.abrir(antes[0]["ruta_bucket"]).is_file()


def simultaneas(entrega, acciones):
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
            peticiones = [hilos.submit(accion) for accion in acciones]
            esperando = 0
            limite = time.monotonic() + 10
            while esperando < 2 and time.monotonic() < limite:
                time.sleep(0.05)
                esperando = db.execute(
                    "SELECT count(DISTINCT pid) FROM pg_locks WHERE NOT granted AND pid = ANY(%s)",
                    (list(conexiones),),
                ).fetchone()[0]
            db.commit()
            assert esperando == 2
            return [p.result(timeout=10) for p in peticiones]
    finally:
        app.dependency_overrides.pop(obtener_conexion)


@pytest.mark.parametrize(
    "estados",
    [("aceptado", "aceptado"), ("aceptado", "rechazado"), ("rechazado", "rechazado")],
)
def test_revisiones_simultaneas_respetan_las_transiciones(entrega, documento, estados):
    respuestas = simultaneas(
        entrega,
        [
            lambda estado=estado: revisar(
                entrega, documento, estado, comentario_revision="Revisado"
            )
            for estado in estados
        ],
    )
    codigos = sorted(r.status_code for r in respuestas)
    if codigos == [200, 200]:
        # Aceptar primero permite la rectificación posterior; al rechazar
        # primero, la aceptación posterior debe ser rechazada con 409.
        assert estados == ("aceptado", "rechazado")
        ganadora = respuestas[1].json()
    else:
        assert codigos == [200, 409]
        ganadora = next(r.json() for r in respuestas if r.status_code == 200)
    (guardado,) = documentos(entrega)
    assert guardado["estado"] == ganadora["estado"]
    assert guardado["comentario_revision"] == ganadora["comentario_revision"]
    assert tareas(entrega)[0][3] == (
        "hecha" if guardado["estado"] == "aceptado" else "en_curso"
    )


def test_aceptacion_y_entrega_simultaneas_no_sustituyen_el_aceptado(
    entrega, documento, tmp_path
):
    revision, nueva = simultaneas(
        entrega, [lambda: revisar(entrega, documento), lambda: subir(entrega)]
    )
    assert revision.status_code == 200
    assert nueva.status_code == 409
    assert len(documentos(entrega)) == 1
    assert len(list(tmp_path.rglob("*.pdf"))) == 1
