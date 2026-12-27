"""Corregir fechas de tareas ya aceptadas no reabre ni altera sus revisiones."""

from types import SimpleNamespace

import psycopg
import pytest
from psycopg.rows import dict_row

from app import almacenamiento
from app.db import obtener_conexion
from app.main import app
from tests import test_documentos as datos_documentos
from tests import test_tareas as datos_tareas
from tests.conftest import conectar
from tests.test_documentos import documentos, subir, tareas
from tests.test_revision_documentos import revisar, simultaneas

entrega = datos_documentos.entrega


@pytest.fixture
def aceptado(entrega):
    documento = subir(entrega).json()["id"]
    with conectar() as db:
        db.execute(
            "UPDATE documento SET subido_en = current_date - 8 WHERE id = %s",
            (documento,),
        )
    assert revisar(entrega, documento).status_code == 200
    return documento


def corregir(entrega, dias):
    return entrega.api.patch(
        f"/api/tareas/{entrega.tarea_id}",
        json={"estado": "hecha", "fecha": datos_tareas.dia(dias).isoformat()},
    )


def test_corregir_conserva_timestamps_y_propaga_inicio(entrega, aceptado):
    antes, historial = tareas(entrega), documentos(entrega)
    respuesta = corregir(entrega, -5)
    assert respuesta.status_code == 200
    assert respuesta.json()["fecha_fin"] == datos_tareas.dia(-5).isoformat()
    assert respuesta.json()["posteriores_afectadas"] == []
    primera, siguiente = tareas(entrega)
    assert primera[3:5] == antes[0][3:5]
    assert primera[5] == datos_tareas.dia(-5)
    assert primera[6] == antes[0][6]
    assert siguiente[3:] == ("en_curso", datos_tareas.dia(-5), None, None)
    assert documentos(entrega) == historial
    assert (
        almacenamiento.abrir(historial[0]["ruta_bucket"]).read_bytes()
        == datos_documentos.PDF
    )
    assert subir(entrega).status_code == 409
    # La fecha se puede corregir sin anular; la rectificación sigue independiente.
    assert (
        revisar(entrega, aceptado, "rechazado", comentario_revision="Error").status_code
        == 200
    )
    assert tareas(entrega)[0][5:] == (None, None)


@pytest.mark.parametrize("dias", [1, -9, -11])
def test_fecha_invalida_no_altera_nada(entrega, aceptado, dias):
    antes, historial = tareas(entrega), documentos(entrega)
    assert corregir(entrega, dias).status_code == 422
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_fecha_no_puede_preceder_al_inicio_aunque_ya_hubiera_entrega(entrega, aceptado):
    with conectar() as db:
        db.execute(
            "UPDATE documento SET subido_en = current_date - 15 WHERE id = %s",
            (aceptado,),
        )
    antes, historial = tareas(entrega), documentos(entrega)
    respuesta = corregir(entrega, -11)
    assert (
        respuesta.status_code == 422
        and "cuando empezó el paso" in respuesta.json()["detail"]
    )
    assert tareas(entrega) == antes and documentos(entrega) == historial


@pytest.mark.parametrize("estado", ["pendiente", "en_curso", "omitida"])
def test_una_fecha_no_permite_completar_manualmente(entrega, estado):
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = %s WHERE id = %s",
            (estado, entrega.tarea_id),
        )
    antes = tareas(entrega)
    assert corregir(entrega, 0).status_code == 409
    assert tareas(entrega) == antes and documentos(entrega) == []


@pytest.mark.parametrize("estado_documento", [None, "pendiente", "rechazado"])
def test_tarea_hecha_sin_aceptado_no_admite_correccion(entrega, estado_documento):
    if estado_documento is not None:
        documento = subir(entrega).json()["id"]
        if estado_documento == "rechazado":
            assert (
                revisar(
                    entrega, documento, "rechazado", comentario_revision="Error"
                ).status_code
                == 200
            )
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = 'hecha', fecha_fin = current_date, fecha_registro = now() WHERE id = %s",
            (entrega.tarea_id,),
        )
    antes, historial = tareas(entrega), documentos(entrega)
    respuesta = corregir(entrega, 0)
    assert (
        respuesta.status_code == 409
        and "no tiene un documento aceptado" in respuesta.json()["detail"]
    )
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_correccion_no_se_admite_en_asignacion_cerrada(entrega, aceptado):
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (entrega.asignacion_id,),
        )
    antes, historial = tareas(entrega), documentos(entrega)
    assert corregir(entrega, -5).status_code == 409
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_correccion_respeta_documento_posterior_pendiente(entrega, aceptado):
    siguiente = tareas(entrega)[1][0]
    with conectar() as db:
        db.execute(
            "UPDATE paso SET tipo = 'subir' WHERE id = (SELECT paso_id FROM tarea_cliente WHERE id = %s)",
            (siguiente,),
        )
    posterior = SimpleNamespace(**(vars(entrega) | {"tarea_id": siguiente}))
    assert subir(posterior).status_code == 201
    antes, historial = tareas(entrega), documentos(entrega)
    respuesta = corregir(entrega, -5)
    assert (
        respuesta.status_code == 409
        and "documentos pendientes" in respuesta.json()["detail"]
    )
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_correccion_no_puede_dejar_posterior_con_fin_anterior_a_inicio(
    entrega, aceptado
):
    assert corregir(entrega, -5).status_code == 200
    siguiente = tareas(entrega)[1][0]
    assert (
        entrega.api.patch(
            f"/api/tareas/{siguiente}",
            json={"estado": "hecha", "fecha": datos_tareas.dia(-3).isoformat()},
        ).status_code
        == 200
    )
    antes, historial = tareas(entrega), documentos(entrega)
    assert corregir(entrega, -2).status_code == 422
    assert tareas(entrega) == antes and documentos(entrega) == historial


@pytest.mark.parametrize("momento", ["propagar", "tarea", "confirmar"])
def test_fallo_sql_revierte_toda_la_correccion(entrega, aceptado, momento):
    antes, historial = tareas(entrega), documentos(entrega)
    with conectar() as db:
        db.row_factory = dict_row
        db.execute(
            "CREATE TEMP TABLE fallo_fecha (id integer PRIMARY KEY, anterior integer REFERENCES fallo_fecha(id) DEFERRABLE INITIALLY DEFERRED)"
        )
        db.commit()

        class ConexionConFallo:
            def transaction(self):
                return db.transaction()

            def execute(self, consulta, parametros=None):
                if (momento == "propagar" and "SET fecha_inicio = %s" in consulta) or (
                    momento == "tarea" and "SET estado = %s" in consulta
                ):
                    db.execute("SELECT 1 / 0")
                resultado = db.execute(consulta, parametros)
                if momento == "confirmar" and "SET estado = %s" in consulta:
                    db.execute("INSERT INTO fallo_fecha VALUES (1, 2)")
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
                corregir(entrega, -5)
        finally:
            app.dependency_overrides.pop(obtener_conexion)
    assert tareas(entrega) == antes and documentos(entrega) == historial


def test_corregir_y_rectificar_simultaneamente_no_recompleta_la_tarea(
    entrega, aceptado
):
    correccion, rectificacion = simultaneas(
        entrega,
        [
            lambda: corregir(entrega, -5),
            lambda: revisar(
                entrega, aceptado, "rechazado", comentario_revision="Error"
            ),
        ],
    )
    assert correccion.status_code in (200, 409) and rectificacion.status_code == 200
    assert documentos(entrega)[0]["estado"] == "rechazado"
    primera, siguiente = tareas(entrega)
    assert primera[3:] == ("en_curso", datos_tareas.dia(-10), None, None)
    assert siguiente[3:] == ("pendiente", None, None, None)


def test_contrato_rectificacion_devuelve_tarea_y_avisos(entrega):
    contrato = entrega.api.get("/openapi.json").json()
    schema = contrato["components"]["schemas"]["DocumentoRevisado"]
    assert "tarea" in schema["properties"]
    assert (
        "posteriores_afectadas"
        in contrato["components"]["schemas"]["TareaActualizada"]["properties"]
    )
