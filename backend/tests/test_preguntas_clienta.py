"""Las preguntas frecuentes que ve una clienta: visibles, generales y de su recorrido."""

import pytest

from tests.conftest import PREFIJO, conectar
from tests.test_versiones import perfil  # noqa: F401


@pytest.fixture
def preguntas(perfil):  # noqa: F811
    """Dos generales, dos de F3, una de F1 y una de G1. Una general y una de F3, ocultas."""
    with conectar() as db:
        for paso, pregunta, orden, activa in [
            (None, "General", 1, True),
            (None, "General oculta", 2, False),
            ("G1", "De G1", 1, True),
            ("F3", "De F3", 2, True),
            ("F3", "De F3 oculta", 1, False),
            ("F1", "De F1", 1, True),
        ]:
            db.execute(
                "INSERT INTO faq (paso_id, pregunta, respuesta, orden, activa)"
                " VALUES (%s, %s, 'Sí.', %s, %s)",
                (perfil.pasos.get(paso), PREFIJO + pregunta, orden, activa),
            )
    yield perfil
    with conectar() as db:
        db.execute("DELETE FROM faq WHERE pregunta LIKE %s", (PREFIJO + "%",))


def ve(perfil, clienta):  # noqa: F811
    """[(pregunta, paso)] de las de prueba que ve la clienta."""
    r = perfil.api.get(f"/api/clientas/{perfil.clientas[clienta]}/preguntas")
    assert r.status_code == 200
    return [
        (p["pregunta"].removeprefix(PREFIJO), (p["paso"] or "").removeprefix(PREFIJO))
        for p in r.json()
        if p["pregunta"].startswith(PREFIJO)
    ]


def test_generales_y_de_su_recorrido_en_orden(preguntas):
    assert ve(preguntas, "Ana") == [
        ("General", ""),
        ("De F1", "F1"),
        ("De F3", "F3"),
        ("De G1", "G1"),
    ]


def test_sin_recorrido_solo_ve_las_generales(preguntas):
    with conectar() as db:
        db.execute(
            "DELETE FROM asignacion WHERE id = %s", (preguntas.asignaciones["Ana"],)
        )
    assert ve(preguntas, "Ana") == [("General", "")]


def test_no_ve_las_de_un_paso_que_no_tiene(preguntas):
    with conectar() as db:
        db.execute(
            "DELETE FROM tarea_cliente WHERE asignacion_id = %s AND paso_id = %s",
            (preguntas.asignaciones["Ana"], preguntas.pasos["G1"]),
        )
    assert ("De G1", "G1") not in ve(preguntas, "Ana")
    assert ("De G1", "G1") in ve(preguntas, "Bea")


def test_clienta_que_no_existe(cliente):
    r = cliente.get("/api/clientas/999999/preguntas")
    assert (r.status_code, r.json()["detail"]) == (404, "No se encontró la clienta.")
