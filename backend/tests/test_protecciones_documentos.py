"""Protecciones documentales sin cambiar la recolocación de #60."""

import pytest

from tests import test_documentos as datos_documentos
from tests import test_tareas as datos_tareas
from tests.conftest import conectar
from tests.test_documentos import documentos, subir, tareas
from tests.test_revision_documentos import revisar

entrega = datos_documentos.entrega
recorrido = datos_tareas.recorrido


@pytest.mark.parametrize("estado", ["pendiente", "en_curso"])
def test_no_completar_subir_manualmente(entrega, estado):
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = %s WHERE id = %s",
            (estado, entrega.tarea_id),
        )
    antes = tareas(entrega)
    respuesta = entrega.api.patch(
        f"/api/tareas/{entrega.tarea_id}",
        json={"estado": "hecha", "desde_documento": True},
    )
    assert respuesta.status_code == 409
    assert "solo se completan al aceptar" in respuesta.json()["detail"]
    assert tareas(entrega) == antes


def test_no_omitir_una_entrega_pendiente(entrega):
    assert subir(entrega).status_code == 201
    antes = tareas(entrega)
    respuesta = entrega.api.patch(
        f"/api/tareas/{entrega.tarea_id}", json={"estado": "omitida"}
    )
    assert respuesta.status_code == 409
    assert "documentos pendientes" in respuesta.json()["detail"]
    assert tareas(entrega) == antes
    assert documentos(entrega)[0]["estado"] == "pendiente"


def test_no_deshacer_ni_sustituir_una_tarea_aceptada(entrega):
    documento = subir(entrega).json()["id"]
    assert revisar(entrega, documento).status_code == 200
    antes, historial = tareas(entrega), documentos(entrega)
    respuesta = entrega.api.patch(
        f"/api/tareas/{entrega.tarea_id}", json={"estado": "pendiente"}
    )
    assert respuesta.status_code == 409
    assert "documento aceptado" in respuesta.json()["detail"]
    assert subir(entrega).status_code == 409
    assert tareas(entrega) == antes
    assert documentos(entrega) == historial


def test_aceptado_heredado_en_tarea_en_curso_tampoco_se_sustituye(entrega):
    documento = subir(entrega).json()["id"]
    assert revisar(entrega, documento).status_code == 200
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = 'en_curso', fecha_fin = NULL, fecha_registro = NULL"
            " WHERE id = %s",
            (entrega.tarea_id,),
        )
    anteriores = documentos(entrega)
    respuesta = subir(entrega)
    assert respuesta.status_code == 409
    assert "WhatsApp" in respuesta.json()["detail"]
    assert documentos(entrega) == anteriores


def preparar_entrega(recorrido, nombre):
    with conectar() as db:
        db.execute(
            "UPDATE paso SET tipo = 'subir' WHERE id ="
            " (SELECT paso_id FROM tarea_cliente WHERE id = %s)",
            (recorrido.ids[nombre],),
        )
    respuesta = recorrido.api.post(
        f"/api/tareas/{recorrido.ids[nombre]}/documentos",
        files={"fichero": ("a.pdf", datos_documentos.PDF, "application/pdf")},
    )
    assert respuesta.status_code == 201
    return respuesta.json()["id"]


def test_no_deshacer_un_anterior_si_reinicia_una_entrega_pendiente(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    documento = preparar_entrega(recorrido, "A2")
    antes = datos_tareas.leer(recorrido)
    respuesta = datos_tareas.cambiar(recorrido, "A1", "pendiente")
    assert respuesta.status_code == 409
    assert datos_tareas.leer(recorrido) == antes
    assert (
        revisar(
            recorrido, documento, "rechazado", comentario_revision="Corregir"
        ).status_code
        == 200
    )
    assert datos_tareas.leer(recorrido) == antes


def test_pendiente_no_impide_cambios_en_la_fase_paralela(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.B_Y_C)
    preparar_entrega(recorrido, "B1")
    assert datos_tareas.cambiar(recorrido, "C1", "hecha").status_code == 200
    assert datos_tareas.leer(recorrido)["B1"] == datos_tareas.B_Y_C["B1"]


def test_aceptar_respeta_fases_paralelas_y_espera_a_ambas(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.FALTA_B3)
    # C1 sigue en curso: D1 no puede comenzar al aceptar B3.
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = 'en_curso', fecha_fin = NULL, fecha_registro = NULL"
            " WHERE id = %s",
            (recorrido.ids["C1"],),
        )
    documento = preparar_entrega(recorrido, "B3")
    inicio_c = datos_tareas.leer(recorrido)["C1"]
    assert revisar(recorrido, documento).status_code == 200
    assert datos_tareas.leer(recorrido)["C1"] == inicio_c
    assert "D1" not in datos_tareas.leer(recorrido)
    assert datos_tareas.cambiar(recorrido, "C1", "hecha").status_code == 200
    assert datos_tareas.leer(recorrido)["D1"][0] == "en_curso"


def test_aceptacion_bloqueada_revierte_documento_y_tarea(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.A3_EN_CURSO)
    documento = preparar_entrega(recorrido, "A3")
    # Simula un bloqueante anterior reabierto o datos heredados incoherentes.
    datos_tareas.poner(
        recorrido, {**datos_tareas.A3_EN_CURSO, "A2": ("pendiente", None, None)}
    )
    antes = datos_tareas.leer(recorrido)
    respuesta = revisar(recorrido, documento)
    assert respuesta.status_code == 409
    assert "Antes hay que completar" in respuesta.json()["detail"]
    assert datos_tareas.leer(recorrido) == antes
    with conectar() as db:
        assert db.execute(
            "SELECT estado, revisado_por, revisado_en FROM documento WHERE id = %s",
            (documento,),
        ).fetchone() == ("pendiente", None, None)


def test_al_aceptar_un_bloqueante_se_desbloquea_lo_siguiente(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    documento = preparar_entrega(recorrido, "A2")
    assert datos_tareas.cambiar(recorrido, "A3", "hecha").status_code == 409
    assert revisar(recorrido, documento).status_code == 200
    assert datos_tareas.cambiar(recorrido, "A3", "hecha").status_code == 200


def test_tras_rechazar_se_puede_omitir_sin_borrar_el_documento(entrega):
    documento = subir(entrega).json()["id"]
    assert (
        revisar(
            entrega, documento, "rechazado", comentario_revision="No aplica"
        ).status_code
        == 200
    )
    rechazado = documentos(entrega)
    assert (
        entrega.api.patch(
            f"/api/tareas/{entrega.tarea_id}", json={"estado": "omitida"}
        ).status_code
        == 200
    )
    assert documentos(entrega) == rechazado


@pytest.mark.parametrize(
    ("actual", "nuevo"),
    [("subir", "marcar"), ("subir", "ver"), ("marcar", "subir"), ("ver", "subir")],
)
def test_no_cambiar_tipo_documental_de_un_paso_asignado(entrega, actual, nuevo):
    with conectar() as db:
        db.execute("UPDATE paso SET tipo = %s WHERE id = %s", (actual, entrega.paso_id))
    respuesta = entrega.api.patch(f"/api/pasos/{entrega.paso_id}", json={"tipo": nuevo})
    assert respuesta.status_code == 409
    with conectar() as db:
        assert (
            db.execute(
                "SELECT tipo FROM paso WHERE id = %s", (entrega.paso_id,)
            ).fetchone()[0]
            == actual
        )


def test_se_pueden_editar_otros_campos_de_un_paso_documental(entrega):
    # Todas las que tienen el paso reciben el cambio (#39).
    clientas = entrega.api.get(f"/api/pasos/{entrega.paso_id}/clientas").json()
    respuesta = entrega.api.patch(
        f"/api/pasos/{entrega.paso_id}",
        json={
            "tipo": "subir",
            "dias_esperados": 12,
            "clientas": [c["id"] for c in clientas],
        },
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["dias_esperados"] == 12


def test_paso_sin_tareas_admite_cambiar_a_subir(entrega):
    with conectar() as db:
        fase = db.execute(
            "SELECT fase_id FROM paso WHERE id = %s", (entrega.paso_id,)
        ).fetchone()[0]
    nuevo = entrega.api.post(
        f"/api/fases/{fase}/pasos",
        json={
            "nombre": "[test] Libre",
            "tipo": "marcar",
            "depende_de": "profe",
            "clientas": [],  # no llega a nadie, así que no tiene tareas (#39)
        },
    )
    assert nuevo.status_code == 201
    respuesta = entrega.api.patch(
        f"/api/pasos/{nuevo.json()['id']}", json={"tipo": "subir"}
    )
    assert respuesta.status_code == 200
