"""Lo que el recorrido dice de cada paso: qué lo frena, su material y sus preguntas."""

import pytest

from tests.conftest import PREFIJO, conectar
from tests.test_tareas import poner, recorrido  # noqa: F401

FRENA_A2 = {"nombre": PREFIJO + "A2", "fase": PREFIJO + "A"}
A2_EN_CURSO = {"A1": ("hecha", -30, -20), "A2": ("en_curso", -20, None)}


def ver(recorrido, vista=""):  # noqa: F811
    """Las tareas del recorrido, por el nombre de su paso."""
    respuesta = recorrido.api.get(
        f"/api/clientas/{recorrido.cliente_id}/recorrido{vista}"
    )
    assert respuesta.status_code == 200
    return {
        tarea["nombre"].removeprefix(PREFIJO): tarea
        for fase in respuesta.json()["fases"]
        for tarea in fase["tareas"]
    }


def frenadas(recorrido):  # noqa: F811
    return {
        n: t["bloqueada_por"] for n, t in ver(recorrido).items() if t["bloqueada_por"]
    }


def test_un_bloqueante_frena_lo_que_va_detras(recorrido):  # noqa: F811
    poner(recorrido, A2_EN_CURSO)
    assert frenadas(recorrido) == dict.fromkeys(
        ["A3", "B1", "B2", "B3", "C1", "D1"], FRENA_A2
    )
    assert [n for n, t in ver(recorrido).items() if t["bloqueante"]] == ["A2"]


@pytest.mark.parametrize("estado", ["hecha", "omitida"])
def test_al_terminar_el_bloqueante_no_frena(recorrido, estado):  # noqa: F811
    poner(recorrido, {**A2_EN_CURSO, "A2": (estado, -20, -9)})
    assert frenadas(recorrido) == {}


def test_un_paso_ya_terminado_no_sale_frenado(recorrido):  # noqa: F811
    poner(
        recorrido,
        {**A2_EN_CURSO, "A3": ("hecha", -20, -5), "B1": ("omitida", None, None)},
    )
    assert set(frenadas(recorrido)) == {"B2", "B3", "C1", "D1"}


def test_un_bloqueante_no_frena_la_fase_paralela(recorrido):  # noqa: F811
    with conectar() as db:
        db.execute(
            "UPDATE paso SET bloqueante = (nombre = %s) WHERE fase_id = ANY(%s)",
            (PREFIJO + "C1", list(recorrido.fases.values())),
        )
    assert frenadas(recorrido) == {
        "D1": {"nombre": PREFIJO + "C1", "fase": PREFIJO + "C"}
    }


def test_una_fase_quitada_del_perfil_no_frena(recorrido):  # noqa: F811
    poner(recorrido, A2_EN_CURSO)
    with conectar() as db:
        db.execute(
            "DELETE FROM perfil_fase WHERE fase_id = %s", (recorrido.fases["A"],)
        )
    assert frenadas(recorrido) == {}


def test_paso_sin_material_ni_preguntas(recorrido):  # noqa: F811
    tarea = ver(recorrido)["A1"]
    assert (tarea["tipo"], tarea["depende_de"]) == ("marcar", "profe")
    assert tarea["material"] is None and tarea["preguntas"] == []


def test_paso_con_material_y_preguntas(recorrido):  # noqa: F811
    with conectar() as db:
        contenido_id = db.execute(
            "INSERT INTO contenido (tipo, titulo, url_externa)"
            " VALUES ('enlace', %s, 'https://example.com') RETURNING id",
            (PREFIJO + "Enlace",),
        ).fetchone()[0]
        paso_id = db.execute(
            "UPDATE paso SET contenido_id = %s, tipo = 'ver', depende_de = 'externo'"
            " WHERE nombre = %s RETURNING id",
            (contenido_id, PREFIJO + "A1"),
        ).fetchone()[0]
        # Se borran con el paso.
        for pregunta, orden, activa in [
            ("Segunda", 2, True),
            ("Desactivada", 1, False),
            ("Primera", 1, True),
        ]:
            db.execute(
                "INSERT INTO faq (paso_id, pregunta, respuesta, orden, activa)"
                " VALUES (%s, %s, 'Sí', %s, %s)",
                (paso_id, pregunta, orden, activa),
            )
    tareas = ver(recorrido)
    tarea = tareas["A1"]
    assert (tarea["tipo"], tarea["depende_de"]) == ("ver", "externo")
    assert tarea["material"] == {
        "id": contenido_id,
        "tipo": "enlace",
        "titulo": PREFIJO + "Enlace",
        "url_externa": "https://example.com",
        "tamano_bytes": None,
        "duracion_seg": None,
        "tiene_fichero": False,
    }
    assert [p["pregunta"] for p in tarea["preguntas"]] == ["Primera", "Segunda"]
    assert tareas["A2"]["material"] is None and tareas["A2"]["preguntas"] == []


def test_estado_del_ultimo_documento(recorrido):  # noqa: F811
    """Cuenta el último que entregó, aunque se haya guardado antes que otro."""
    assert ver(recorrido)["A1"]["documento"] is None
    with conectar() as db:
        for estado, hace_dias in [("pendiente", 1), ("rechazado", 3)]:
            db.execute(
                "INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket,"
                " nombre_original, tipo_mime, tamano_bytes, subido_en, estado,"
                " comentario_revision, revisado_por, revisado_en)"
                " SELECT a.cliente_id, t.id, 'x', 'x.pdf', 'application/pdf', 1,"
                " now() - make_interval(days => %(dias)s), %(estado)s,"
                " CASE WHEN %(revisado)s THEN 'Falta la firma' END,"
                " CASE WHEN %(revisado)s THEN"
                "  (SELECT min(id) FROM usuario WHERE rol = 'admin') END,"
                " CASE WHEN %(revisado)s THEN now() END"
                " FROM tarea_cliente t JOIN asignacion a ON a.id = t.asignacion_id"
                " JOIN paso p ON p.id = t.paso_id"
                " WHERE a.cliente_id = %(cliente)s AND p.nombre = %(paso)s",
                {
                    "dias": hace_dias,
                    "estado": estado,
                    "revisado": estado != "pendiente",
                    "cliente": recorrido.cliente_id,
                    "paso": PREFIJO + "A1",
                },
            )
    tareas = ver(recorrido)
    assert tareas["A1"]["documento"] == "pendiente"
    assert tareas["A2"]["documento"] is None


# --- Qué tiempos ve la profe (#66) ---

TIEMPOS = ("fecha_inicio", "fecha_fin", "dias_en_curso", "dias_esperados")


def ver_como_profe(recorrido):  # noqa: F811
    return ver(recorrido, "?vista=profe")


def test_la_profe_solo_recibe_los_tiempos_visibles(recorrido):  # noqa: F811
    poner(recorrido, A2_EN_CURSO)
    with conectar() as db:
        db.execute(
            "UPDATE paso SET dias_esperados = 7, tiempos_visibles = nombre = %s"
            " WHERE nombre = ANY(%s)",
            (PREFIJO + "A2", [PREFIJO + "A1", PREFIJO + "A2", PREFIJO + "B1"]),
        )
    admin, profe = ver(recorrido), ver_como_profe(recorrido)
    # Lo que el admin enseña llega igual; de los demás, ningún tiempo.
    assert profe["A2"] == admin["A2"]
    assert (admin["A2"]["dias_en_curso"], admin["A2"]["dias_esperados"]) == (20, 7)
    for paso in ("A1", "B1"):
        assert admin[paso]["dias_esperados"] == 7
        assert [profe[paso][campo] for campo in TIEMPOS] == [None] * 4
        # Todo lo demás no cambia.
        assert {**admin[paso], **dict.fromkeys(TIEMPOS)} == profe[paso]


def test_la_vista_tiene_que_existir(recorrido):  # noqa: F811
    for ruta in ("recorrido", "progreso"):
        r = recorrido.api.get(f"/api/clientas/{recorrido.cliente_id}/{ruta}?vista=otra")
        assert r.status_code == 422


def test_vista_de_la_profe_de_una_clienta_inexistente(cliente):
    for ruta in ("recorrido", "progreso"):
        r = cliente.get(f"/api/clientas/999999/{ruta}?vista=profe")
        assert r.status_code == 404
