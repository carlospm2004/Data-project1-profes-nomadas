"""Entrega sin avanzar; revisión y promoción con las reglas de #60 y #68."""

from datetime import datetime
from types import SimpleNamespace

import pytest

from app import almacenamiento
from tests import test_tareas as datos_tareas
from tests.conftest import conectar
from tests.test_documentos import documentos, subir, tareas
from tests.test_revision_documentos import revisar, simultaneas

recorrido = datos_tareas.recorrido


def documental(recorrido, nombre):
    with conectar() as db:
        db.execute(
            "UPDATE paso SET tipo = 'subir' WHERE id ="
            " (SELECT paso_id FROM tarea_cliente WHERE id = %s)",
            (recorrido.ids[nombre],),
        )
    return SimpleNamespace(**(vars(recorrido) | {"tarea_id": recorrido.ids[nombre]}))


def bloquear(recorrido, nombre):
    with conectar() as db:
        db.execute(
            "UPDATE paso SET bloqueante = true WHERE id ="
            " (SELECT paso_id FROM tarea_cliente WHERE id = %s)",
            (recorrido.ids[nombre],),
        )


def test_entregar_y_aceptar_antes_de_entrar_formalmente_en_curso(recorrido):
    entrega = documental(recorrido, "A2")
    antes = tareas(recorrido)
    respuesta = subir(entrega)
    assert respuesta.status_code == 201
    documento = respuesta.json()["id"]
    assert tareas(recorrido) == antes
    cola = recorrido.api.get("/api/documentos?estado=pendiente")
    assert cola.status_code == 200
    assert documento in [d["id"] for d in cola.json()]
    assert recorrido.ids["A2"] not in [
        p["tarea_id"]
        for p in recorrido.api.get(
            f"/api/clientas/{recorrido.cliente_id}/progreso"
        ).json()["pasos_en_curso"]
    ]
    revisado = revisar(entrega, documento)
    assert revisado.status_code == 200
    assert datos_tareas.leer(recorrido) == {
        "A1": ("en_curso", -30, None),
        "A2": ("hecha", -30, 0),
    }
    with conectar() as db:
        assert db.execute(
            "SELECT fecha_registro FROM tarea_cliente WHERE id = %s",
            (entrega.tarea_id,),
        ).fetchone()[0] == datetime.fromisoformat(revisado.json()["revisado_en"])
    # La aceptación adelantada no salta el paso anterior que sigue en curso.
    assert datos_tareas.cambiar(recorrido, "A1", "hecha", -5).status_code == 200
    assert datos_tareas.leer(recorrido)["A3"] == ("en_curso", 0, None)
    assert subir(entrega).status_code == 409
    assert datos_tareas.cambiar(recorrido, "A2", "pendiente").status_code == 409
    aceptado = documentos(recorrido)
    assert datos_tareas.cambiar(recorrido, "A2", "hecha", 0).status_code == 200
    assert documentos(recorrido) == aceptado


@pytest.mark.parametrize(
    ("bloqueante", "destino", "paralelas", "codigo"),
    [
        ("A1", "A2", False, 409),
        ("A2", "B1", False, 409),
        ("A2", "D1", False, 409),
        ("B1", "B2", True, 409),
        ("B1", "D1", True, 409),
        ("C1", "B2", True, 201),
    ],
)
def test_entrega_respeta_bloqueantes_y_fases_paralelas(
    recorrido, tmp_path, bloqueante, destino, paralelas, codigo
):
    if paralelas:
        datos_tareas.poner(recorrido, datos_tareas.B_Y_C)
    entrega = documental(recorrido, destino)
    bloquear(recorrido, bloqueante)
    antes = tareas(recorrido)
    respuesta = subir(entrega)
    assert respuesta.status_code == codigo
    assert tareas(recorrido) == antes
    if codigo == 409:
        assert "Antes hay que completar" in respuesta.json()["detail"]
        assert documentos(recorrido) == []
        assert list(tmp_path.rglob("*.pdf")) == []
    else:
        assert documentos(recorrido)[0]["estado"] == "pendiente"
        assert len(list(tmp_path.rglob("*.pdf"))) == 1


def test_rechazar_y_volver_a_entregar_mientras_sigue_pendiente(recorrido, tmp_path):
    entrega = documental(recorrido, "A2")
    antes = tareas(recorrido)
    primero = subir(entrega).json()["id"]
    assert (
        revisar(
            entrega, primero, "rechazado", comentario_revision="Firma de prueba"
        ).status_code
        == 200
    )
    rechazado = documentos(recorrido)[0]
    assert tareas(recorrido) == antes
    segundo = subir(entrega).json()["id"]
    assert primero != segundo
    assert tareas(recorrido) == antes
    assert documentos(recorrido)[0] == rechazado
    assert len(list(tmp_path.rglob("*.pdf"))) == 2
    assert revisar(entrega, segundo).status_code == 200
    historial = recorrido.api.get(f"/api/tareas/{entrega.tarea_id}/documentos").json()
    assert [d["estado"] for d in historial] == ["rechazado", "aceptado"]
    assert historial[0]["comentario_revision"] == "Firma de prueba"


@pytest.mark.parametrize("accion", ["hecha", "omitida"])
@pytest.mark.parametrize("revision", ["aceptado", "rechazado"])
def test_promocion_automatica_con_entrega_anterior_al_inicio(
    recorrido, accion, revision
):
    entrega = documental(recorrido, "A2")
    documento = subir(entrega).json()["id"]
    with conectar() as db:
        db.execute(
            "UPDATE documento SET subido_en = current_date - 10 WHERE id = %s",
            (documento,),
        )
    historial = documentos(recorrido)
    assert datos_tareas.cambiar(recorrido, "A1", accion, -4).status_code == 200
    assert datos_tareas.leer(recorrido)["A2"] == ("en_curso", -4, None)
    assert documentos(recorrido) == historial
    assert historial[0]["subido_en"].date() < datos_tareas.dia(-4)
    antes = tareas(recorrido)
    # La excepción de promoción no permite deshacer ni desiniciar esa tarea.
    assert datos_tareas.cambiar(recorrido, "A1", "pendiente").status_code == 409
    assert tareas(recorrido) == antes
    respuesta = revisar(entrega, documento, revision, comentario_revision="Revisado")
    assert respuesta.status_code == 200
    if revision == "rechazado":
        assert tareas(recorrido) == antes
    else:
        assert datos_tareas.leer(recorrido)["A2"] == ("hecha", -4, 0)
        assert datos_tareas.leer(recorrido)["A3"] == ("en_curso", 0, None)
        if accion == "hecha":
            aceptado = documentos(recorrido)
            assert datos_tareas.cambiar(recorrido, "A1", "hecha", -2).status_code == 200
            assert datos_tareas.leer(recorrido)["A2"] == ("hecha", -2, 0)
            assert documentos(recorrido) == aceptado


def test_aceptar_una_entrega_inicia_la_siguiente_con_documento_pendiente(recorrido):
    primera = documental(recorrido, "A1")
    segunda = documental(recorrido, "A2")
    doc1 = subir(primera).json()["id"]
    doc2 = subir(segunda).json()["id"]
    assert revisar(primera, doc1).status_code == 200
    assert datos_tareas.leer(recorrido) == {
        "A1": ("hecha", -30, 0),
        "A2": ("en_curso", 0, None),
    }
    assert documentos(recorrido)[1]["estado"] == "pendiente"
    assert revisar(segunda, doc2).status_code == 200
    assert datos_tareas.leer(recorrido)["A3"] == ("en_curso", 0, None)


def test_no_omitir_manualmente_una_tarea_pendiente_con_entrega(recorrido):
    entrega = documental(recorrido, "A2")
    assert subir(entrega).status_code == 201
    antes, historial = tareas(recorrido), documentos(recorrido)
    respuesta = datos_tareas.cambiar(recorrido, "A2", "omitida")
    assert respuesta.status_code == 409
    assert "documentos pendientes" in respuesta.json()["detail"]
    assert tareas(recorrido) == antes
    assert documentos(recorrido) == historial


def test_nuevo_bloqueante_impide_aceptar_pero_no_rechazar(recorrido, tmp_path):
    entrega = documental(recorrido, "A2")
    documento = subir(entrega).json()["id"]
    bloquear(recorrido, "A1")
    antes, historial = tareas(recorrido), documentos(recorrido)
    assert revisar(entrega, documento).status_code == 409
    assert tareas(recorrido) == antes
    assert documentos(recorrido) == historial
    assert (
        revisar(
            entrega, documento, "rechazado", comentario_revision="No procede"
        ).status_code
        == 200
    )
    assert tareas(recorrido) == antes
    assert subir(entrega).status_code == 409
    assert len(documentos(recorrido)) == 1
    assert almacenamiento.abrir(historial[0]["ruta_bucket"]).is_file()
    assert len(list(tmp_path.rglob("*.pdf"))) == 1


@pytest.mark.parametrize("propia_en_curso", [False, True])
def test_aceptacion_anticipada_reutiliza_inicio_al_adelantarse(
    recorrido, propia_en_curso
):
    if propia_en_curso:
        datos_tareas.poner(
            recorrido, datos_tareas.B_Y_C | {"C1": ("en_curso", -20, None)}
        )
    else:
        # A2 no bloquea esta prueba: se entrega en una fase futura.
        with conectar() as db:
            db.execute(
                "UPDATE paso SET bloqueante = false WHERE id ="
                " (SELECT paso_id FROM tarea_cliente WHERE id = %s)",
                (recorrido.ids["A2"],),
            )
    entrega = documental(recorrido, "B2")
    documento = subir(entrega).json()["id"]
    assert revisar(entrega, documento).status_code == 200
    assert datos_tareas.leer(recorrido)["B2"] == (
        "hecha",
        -10 if propia_en_curso else -30,
        0,
    )
    # Siempre se mantiene el paso anterior que todavía no ha terminado.
    anterior = "B1" if propia_en_curso else "A1"
    assert datos_tareas.leer(recorrido)[anterior][0] == "en_curso"


def test_aceptacion_anticipada_y_promocion_simultaneas(recorrido):
    entrega = documental(recorrido, "A2")
    documento = subir(entrega).json()["id"]
    avance, revision = simultaneas(
        entrega,
        [
            lambda: datos_tareas.cambiar(recorrido, "A1", "hecha", -5),
            lambda: revisar(entrega, documento),
        ],
    )
    assert avance.status_code == revision.status_code == 200
    resultado = datos_tareas.leer(recorrido)
    assert resultado["A1"] == ("hecha", -30, -5)
    assert resultado["A2"] in [("hecha", -30, 0), ("hecha", -5, 0)]
    assert resultado["A3"] == ("en_curso", 0, None)
    assert len(documentos(recorrido)) == 1
    assert documentos(recorrido)[0]["estado"] == "aceptado"


def test_entrega_y_deshacer_un_bloqueante_se_serializan(recorrido, tmp_path):
    datos_tareas.poner(recorrido, datos_tareas.A2_EN_CURSO)
    entrega = documental(recorrido, "A2")
    bloquear(recorrido, "A1")
    subida, deshacer = simultaneas(
        entrega,
        [
            lambda: subir(entrega),
            lambda: datos_tareas.cambiar(recorrido, "A1", "pendiente"),
        ],
    )
    assert (subida.status_code, deshacer.status_code) in [(201, 409), (409, 200)]
    if subida.status_code == 201:
        assert datos_tareas.leer(recorrido)["A2"] == ("en_curso", -20, None)
        assert len(documentos(recorrido)) == len(list(tmp_path.rglob("*.pdf"))) == 1
    else:
        assert datos_tareas.leer(recorrido) == {"A1": ("en_curso", -30, None)}
        assert documentos(recorrido) == []
        assert list(tmp_path.rglob("*.pdf")) == []
