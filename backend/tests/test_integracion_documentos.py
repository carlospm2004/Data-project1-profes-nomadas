"""Integración de revisión documental con las fechas y el progreso de #68."""

import pytest

from tests import test_tareas as datos_tareas
from tests.conftest import conectar
from tests.test_documentos import documentos, tareas
from tests.test_protecciones_documentos import preparar_entrega
from tests.test_revision_documentos import revisar, simultaneas

recorrido = datos_tareas.recorrido


@pytest.mark.parametrize("dias", [-25, -15])
def test_corregir_un_anterior_no_mueve_una_entrega_pendiente(recorrido, dias):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    preparar_entrega(recorrido, "A2")
    antes, historial = tareas(recorrido), documentos(recorrido)
    respuesta = datos_tareas.cambiar(recorrido, "A1", "hecha", dias)
    assert respuesta.status_code == 409
    assert "documentos pendientes" in respuesta.json()["detail"]
    assert tareas(recorrido) == antes
    assert documentos(recorrido) == historial


def test_corregir_una_paralela_respeta_la_entrega_pendiente(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.B_Y_C)
    preparar_entrega(recorrido, "B1")
    assert datos_tareas.cambiar(recorrido, "C1", "hecha", -5).status_code == 200
    antes, historial = tareas(recorrido), documentos(recorrido)
    assert datos_tareas.cambiar(recorrido, "C1", "hecha", -3).status_code == 200
    despues = tareas(recorrido)
    assert [t for t in despues if t[0] != recorrido.ids["C1"]] == [
        t for t in antes if t[0] != recorrido.ids["C1"]
    ]
    assert documentos(recorrido) == historial


def test_no_corregir_el_final_documental_antes_de_la_entrega(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    documento = preparar_entrega(recorrido, "A2")
    assert revisar(recorrido, documento).status_code == 200
    antes, historial = tareas(recorrido), documentos(recorrido)
    respuesta = datos_tareas.cambiar(recorrido, "A2", "hecha", -1)
    assert respuesta.status_code == 422
    assert "anterior a la entrega" in respuesta.json()["detail"]
    assert tareas(recorrido) == antes
    assert documentos(recorrido) == historial


@pytest.mark.parametrize("dias", [-25, -15, 0])
def test_corregir_un_anterior_solo_mueve_el_inicio_aceptado(recorrido, dias):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    documento = preparar_entrega(recorrido, "A2")
    assert revisar(recorrido, documento).status_code == 200
    historial = documentos(recorrido)
    with conectar() as db:
        antes = db.execute(
            "SELECT estado, fecha_fin, fecha_registro FROM tarea_cliente WHERE id = %s",
            (recorrido.ids["A2"],),
        ).fetchone()
    respuesta = datos_tareas.cambiar(recorrido, "A1", "hecha", dias)
    assert respuesta.status_code == 200
    assert respuesta.json()["posteriores_afectadas"] == []
    with conectar() as db:
        assert (
            db.execute(
                "SELECT estado, fecha_fin, fecha_registro FROM tarea_cliente WHERE id = %s",
                (recorrido.ids["A2"],),
            ).fetchone()
            == antes
        )
        assert db.execute(
            "SELECT fecha_inicio FROM tarea_cliente WHERE id = %s",
            (recorrido.ids["A2"],),
        ).fetchone()[0] == datos_tareas.dia(dias)
    assert documentos(recorrido) == historial


@pytest.mark.parametrize("origen", ["entrega", "rechazo_anterior", "aceptacion"])
def test_inicio_puede_seguir_a_entrega_pero_no_a_aceptacion(recorrido, origen):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    documento = preparar_entrega(recorrido, "A2")
    if origen == "rechazo_anterior":
        assert (
            revisar(
                recorrido, documento, "rechazado", comentario_revision="Otra versión"
            ).status_code
            == 200
        )
        anterior = documento
        documento = preparar_entrega(recorrido, "A2")
    else:
        anterior = documento
    assert revisar(recorrido, documento).status_code == 200
    with conectar() as db:
        # Simula fechas históricas. El nuevo inicio (-5) sería anterior al fin
        # de la tarea (hoy), pero posterior a una entrega o revisión (-10).
        columna = "revisado_en" if origen == "aceptacion" else "subido_en"
        if columna == "revisado_en":
            db.execute(
                "UPDATE documento SET subido_en = current_date - 12 WHERE id = %s",
                (documento,),
            )
        db.execute(
            f"UPDATE documento SET {columna} = current_date - 10 WHERE id = %s",
            (anterior,),
        )
    antes, historial = tareas(recorrido), documentos(recorrido)
    respuesta = datos_tareas.cambiar(recorrido, "A1", "hecha", -5)
    if origen == "aceptacion":
        assert respuesta.status_code == 422
        assert "cuando se aceptó su documento" in respuesta.json()["detail"]
        assert tareas(recorrido) == antes
    else:
        assert respuesta.status_code == 200
        resultado = datos_tareas.leer(recorrido)
        assert resultado["A1"] == ("hecha", -30, -5)
        assert resultado["A2"] == ("hecha", -5, 0)
        assert resultado["A3"] == ("en_curso", 0, None)
    assert documentos(recorrido) == historial


def test_aceptar_tras_omision_respeta_su_fecha_y_avanza(recorrido):
    assert datos_tareas.cambiar(recorrido, "A1", "omitida", -12).status_code == 200
    documento = preparar_entrega(recorrido, "A2")
    assert revisar(recorrido, documento).status_code == 200
    resultado = datos_tareas.leer(recorrido)
    assert resultado["A1"] == ("omitida", -30, -12)
    assert resultado["A2"] == ("hecha", -12, 0)
    assert resultado["A3"] == ("en_curso", 0, None)


@pytest.mark.parametrize("estado", ["aceptado", "rechazado"])
def test_corregir_y_revisar_simultaneamente_se_serializan(recorrido, estado):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    documento = preparar_entrega(recorrido, "A2")
    correccion, revision = simultaneas(
        recorrido,
        [
            lambda: datos_tareas.cambiar(recorrido, "A1", "hecha", -15),
            lambda: revisar(
                recorrido, documento, estado, comentario_revision="Revisado"
            ),
        ],
    )
    assert revision.status_code == 200
    assert correccion.status_code in (200, 409)
    resultado = datos_tareas.leer(recorrido)
    assert resultado["A1"] == (
        "hecha",
        -30,
        -15 if correccion.status_code == 200 else -20,
    )
    inicio = -15 if correccion.status_code == 200 else -20
    assert resultado["A2"] == (
        "hecha" if estado == "aceptado" else "en_curso",
        inicio,
        0 if estado == "aceptado" else None,
    )
    assert documentos(recorrido)[0]["estado"] == estado
    assert documentos(recorrido)[0]["comentario_revision"] == "Revisado"


def test_progreso_refleja_rechazo_nueva_entrega_y_aceptacion(recorrido):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    documento = preparar_entrega(recorrido, "A2")
    assert (
        revisar(
            recorrido, documento, "rechazado", comentario_revision="Falta firma"
        ).status_code
        == 200
    )
    url = f"/api/clientas/{recorrido.cliente_id}/progreso"
    progreso = recorrido.api.get(url)
    assert progreso.status_code == 200
    assert any(
        a["tipo"] == "documento_rechazado" and a["comentario"] == "Falta firma"
        for a in progreso.json()["avisos"]
    )
    nuevo = preparar_entrega(recorrido, "A2")
    assert not any(
        a["tipo"] == "documento_rechazado"
        for a in recorrido.api.get(url).json()["avisos"]
    )
    assert revisar(recorrido, nuevo).status_code == 200
    final = recorrido.api.get(url).json()
    assert final["pasos_hechos"] == 2
    assert [p["tarea_id"] for p in final["pasos_en_curso"]] == [recorrido.ids["A3"]]
    assert [d["estado"] for d in documentos(recorrido)] == ["rechazado", "aceptado"]
