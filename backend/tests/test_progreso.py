"""Tests del progreso: avance, retrasos, ritmo y avisos.

Usa el recorrido de prueba de test_tareas (A → B y C en paralelo → D) con hitos y
plazos propios, para que el resultado no dependa del histórico:

    hitos:  A1 = H1, B1 = H2, C1 = H3, D1 = H4
    plazos: H1 → H2: p75 = 10 días, p90 = 20 días, con 5 profes
            H3 → H4: lo mismo, pero solo con 4 profes
"""

import pytest

from tests.conftest import PREFIJO, conectar
from tests.test_tareas import A2_EN_CURSO, AL_EMPEZAR, B2_Y_C, FALTA_D1, dia, poner
from tests.test_tareas import recorrido  # noqa: F401 (es una fixture)

HITOS = {"A1": "H1", "B1": "H2", "C1": "H3", "D1": "H4"}
DIAS_ESPERADOS = {"A2": 10, "B1": 5}


@pytest.fixture
def plan(recorrido):  # noqa: F811
    with conectar() as db:
        programa = db.execute(
            "SELECT programa_id FROM cliente WHERE id = %s", (recorrido.cliente_id,)
        ).fetchone()[0]
        hitos = {}
        for orden, (paso, hito) in enumerate(HITOS.items(), start=101):
            hitos[hito] = db.execute(
                "INSERT INTO hito (nombre, orden) VALUES (%s, %s) RETURNING id",
                (PREFIJO + hito, orden),
            ).fetchone()[0]
            db.execute(
                "UPDATE paso SET hito_id = %s WHERE nombre = %s",
                (hitos[hito], PREFIJO + paso),
            )
        for desde, hasta, muestras in (("H1", "H2", 5), ("H3", "H4", 4)):
            db.execute(
                "INSERT INTO duracion_normal (programa_id, hito_desde_id, hito_hasta_id,"
                " dias_p25, dias_mediana, dias_p75, dias_p90, muestras)"
                " VALUES (%s, %s, %s, 2, 5, 10, 20, %s)",
                (programa, hitos[desde], hitos[hasta], muestras),
            )
        for paso, dias in DIAS_ESPERADOS.items():
            db.execute(
                "UPDATE paso SET dias_esperados = %s WHERE nombre = %s",
                (dias, PREFIJO + paso),
            )
    try:
        yield recorrido
    finally:
        ids = list(hitos.values())
        with conectar() as db:
            db.execute(
                "DELETE FROM documento WHERE cliente_id = %s", (recorrido.cliente_id,)
            )
            db.execute("UPDATE paso SET hito_id = NULL WHERE hito_id = ANY(%s)", (ids,))
            db.execute(
                "DELETE FROM duracion_normal WHERE hito_desde_id = ANY(%s)", (ids,)
            )
            db.execute("DELETE FROM hito WHERE id = ANY(%s)", (ids,))


def ver(plan):
    """El progreso de la clienta. Comprueba que el listado dice lo mismo."""
    respuesta = plan.api.get(f"/api/clientas/{plan.cliente_id}/progreso")
    assert respuesta.status_code == 200
    progreso = respuesta.json()
    listado = plan.api.get("/api/clientas").json()
    avance = next(c for c in listado if c["id"] == plan.cliente_id)["avance"]
    assert avance == {campo: progreso[campo] for campo in avance}
    return progreso


def cambiar_clienta(plan, estado):
    with conectar() as db:
        db.execute(
            "UPDATE cliente SET estado = %s WHERE id = %s", (estado, plan.cliente_id)
        )


def avisos(progreso):
    return [(a["tipo"], a["paso"].removeprefix(PREFIJO)) for a in progreso["avisos"]]


def test_avance_y_fase_actual(plan):
    poner(plan, {**B2_Y_C, "A2": ("omitida", None, None)})
    progreso = ver(plan)
    # La omitida no cuenta: quedan 7 de los 8 pasos.
    assert (progreso["pasos_hechos"], progreso["pasos_total"]) == (3, 7)
    fase = progreso["fase_actual"]
    assert (fase["nombre"], fase["posicion"]) == (PREFIJO + "B", 2)
    assert progreso["fases_total"] == 4
    # Una por cada fase en paralelo, en el orden del recorrido.
    assert [p["nombre"] for p in progreso["pasos_en_curso"]] == [
        PREFIJO + "B2",
        PREFIJO + "C1",
    ]


@pytest.mark.parametrize(
    ("dias", "retraso"), [(9, 0), (10, 0), (11, 1)], ids=["antes", "justo", "despues"]
)
def test_retraso_de_un_paso(plan, dias, retraso):
    poner(plan, {"A1": ("hecha", -30, -dias), "A2": ("en_curso", -dias, None)})
    progreso = ver(plan)
    assert progreso["pasos_en_curso"] == [
        {
            "tarea_id": plan.ids["A2"],
            "nombre": PREFIJO + "A2",
            "fase": PREFIJO + "A",
            "depende_de": "profe",
            "dias": dias,
            "dias_esperados": 10,
            "dias_retraso": retraso,
            "por_revisar": False,
        }
    ]
    tipo = "paso_con_retraso" if retraso else "paso_disponible"
    assert avisos(progreso) == [(tipo, "A2")]


def test_sin_dias_esperados_no_hay_retraso(plan):
    progreso = ver(plan)  # A1, en curso desde hace 30 días
    assert progreso["pasos_en_curso"][0]["dias"] == 30
    assert progreso["pasos_en_curso"][0]["dias_retraso"] is None
    assert avisos(progreso) == [("paso_disponible", "A1")]


@pytest.mark.parametrize(
    ("dias", "resultado"),
    [(10, "bien"), (11, "lento"), (20, "lento"), (21, "empujon")],
)
def test_ritmo(plan, dias, resultado):
    poner(plan, {"A1": ("hecha", -30, -dias), "A2": ("en_curso", -dias, None)})
    assert ver(plan)["ritmo"] == {
        "resultado": resultado,
        "tramo": {
            "desde": PREFIJO + "H1",
            "hasta": PREFIJO + "H2",
            "dias": dias,
            "normal": {
                "dias_p25": 2,
                "dias_mediana": 5,
                "dias_p75": 10,
                "dias_p90": 20,
                "muestras": 5,
            },
        },
    }


# Desde qué hito, hasta cuál y cuántos días lleva; None si no hay tramo.
SIN_DATOS = {
    "sin ningún hito alcanzado": (AL_EMPEZAR, None),
    "no se salta un hito aunque no tenga datos": (B2_Y_C, ("H2", "H3", 6)),
    "menos de 5 profes": (FALTA_D1, ("H3", "H4", 2)),
    "un hito posterior ya marcado manda sobre los anteriores sin marcar": (
        {**A2_EN_CURSO, "C1": ("hecha", -10, -4)},
        ("H3", "H4", 4),
    ),
    "un hito omitido no se espera": (
        {**B2_Y_C, "C1": ("omitida", -10, -3)},
        ("H2", "H4", 6),
    ),
    "un hito omitido no cuenta como alcanzado": (
        {**FALTA_D1, "C1": ("omitida", -10, -3)},
        ("H2", "H4", 8),
    ),
    "todos los hitos alcanzados": ({**FALTA_D1, "D1": ("hecha", -2, 0)}, None),
}


@pytest.mark.parametrize(("tareas", "tramo"), SIN_DATOS.values(), ids=SIN_DATOS)
def test_ritmo_sin_datos_suficientes(plan, tareas, tramo):
    poner(plan, tareas)
    ritmo = ver(plan)["ritmo"]
    assert ritmo["resultado"] == "sin-datos"
    if tramo is None:
        assert ritmo["tramo"] is None
    else:
        desde, hasta, dias = tramo
        assert ritmo["tramo"] == {
            "desde": PREFIJO + desde,
            "hasta": PREFIJO + hasta,
            "dias": dias,
            "normal": None,
        }


def test_fuera_de_irlanda_no_hay_ritmo(plan):
    poner(plan, A2_EN_CURSO)
    assert ver(plan)["ritmo"]["resultado"] == "lento"
    with conectar() as db:
        db.execute(
            "UPDATE cliente SET pais_destino_id ="
            " (SELECT id FROM pais WHERE codigo_iso = 'NO') WHERE id = %s",
            (plan.cliente_id,),
        )
    progreso = ver(plan)
    assert progreso["ritmo"]["resultado"] == "sin-datos"
    assert progreso["ritmo"]["tramo"]["normal"] is None
    # El retraso sí: lo decide el admin, no el histórico.
    assert progreso["pasos_en_curso"][0]["dias_retraso"] == 10


def test_en_pausa_no_hay_retraso_ni_ritmo(plan):
    poner(plan, A2_EN_CURSO)
    cambiar_clienta(plan, "pausada")
    progreso = ver(plan)
    assert progreso["estado"] == "pausada"
    assert progreso["ritmo"] is None and progreso["avisos"] == []
    assert progreso["pasos_en_curso"][0]["nombre"] == PREFIJO + "A2"
    assert progreso["pasos_en_curso"][0]["dias_retraso"] is None


@pytest.mark.parametrize("estado", ["colocada", "baja"])
def test_terminada_conserva_el_avance_sin_avisos(plan, estado):
    poner(plan, A2_EN_CURSO)
    cambiar_clienta(plan, estado)
    progreso = ver(plan)
    assert (progreso["pasos_hechos"], progreso["pasos_total"]) == (1, 8)
    assert progreso["ritmo"] is None
    assert progreso["pasos_en_curso"] == [] and progreso["avisos"] == []


def test_un_recorrido_cerrado_no_da_avisos(plan):
    poner(plan, A2_EN_CURSO)
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (plan.asignacion_id,),
        )
    progreso = ver(plan)
    assert progreso["ritmo"] is None
    assert progreso["pasos_en_curso"] == [] and progreso["avisos"] == []


def test_sin_perfil_asignado(plan):
    with conectar() as db:
        db.execute("DELETE FROM asignacion WHERE id = %s", (plan.asignacion_id,))
    assert ver(plan) == {
        "estado": "activa",
        "fase_actual": None,
        "fases_total": 0,
        "pasos_hechos": 0,
        "pasos_total": 0,
        "pasos_en_curso": [],
        "ritmo": {"resultado": "sin-datos", "tramo": None},
        "avisos": [],
    }


def subir_documento(plan, nombre, estado, hace_dias):
    with conectar() as db:
        db.execute(
            "INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket,"
            " nombre_original, tipo_mime, tamano_bytes, subido_en, estado,"
            " comentario_revision, revisado_por, revisado_en)"
            " SELECT %s, %s, 'x', 'x.pdf', 'application/pdf', 1,"
            " now() - make_interval(days => %s), %s, 'Falta la firma', min(id), now()"
            " FROM usuario WHERE rol = 'admin'",
            (plan.cliente_id, plan.ids[nombre], hace_dias, estado),
        )


def test_aviso_de_documento_rechazado(plan):
    subir_documento(plan, "A1", "rechazado", 2)
    assert ver(plan)["avisos"] == [
        {
            "tipo": "documento_rechazado",
            "tarea_id": plan.ids["A1"],
            "paso": PREFIJO + "A1",
            "comentario": "Falta la firma",
        }
    ]
    # Al volver a subirlo, el rechazo anterior deja de contar.
    subir_documento(plan, "A1", "pendiente", 1)
    # La nueva entrega ya espera al equipo: tampoco requiere acción de la profe.
    assert avisos(ver(plan)) == []


def test_un_rechazo_en_un_paso_ya_hecho_no_avisa(plan):
    poner(plan, A2_EN_CURSO)
    subir_documento(plan, "A1", "rechazado", 2)
    assert avisos(ver(plan)) == [("paso_con_retraso", "A2")]


def test_lo_que_no_depende_de_la_profe_no_esta_disponible(plan):
    with conectar() as db:
        db.execute(
            "UPDATE paso SET depende_de = 'externo' WHERE nombre = %s",
            (PREFIJO + "A1",),
        )
    assert ver(plan)["avisos"] == []


def test_una_fase_quitada_del_perfil_no_cuenta(plan):
    with conectar() as db:
        db.execute("DELETE FROM perfil_fase WHERE fase_id = %s", (plan.fases["A"],))
    progreso = ver(plan)
    assert (progreso["pasos_total"], progreso["fases_total"]) == (5, 3)
    assert progreso["pasos_en_curso"] == []


def test_progreso_de_una_clienta_inexistente(cliente):
    respuesta = cliente.get("/api/clientas/0/progreso")
    assert respuesta.status_code == 404
    assert respuesta.json()["detail"] == "No se encontró la clienta."


def poner_estados(plan, *cambios):
    """Su historial, desde el alta hace 60 días. Se queda en el último estado."""
    with conectar() as db:
        for estado, dias in (("activa", -60), *cambios):
            db.execute(
                "INSERT INTO cambio_estado (cliente_id, estado, fecha)"
                " VALUES (%s, %s, current_date + %s::int)",
                (plan.cliente_id, estado, dias),
            )
    cambiar_clienta(plan, cambios[-1][0])


@pytest.mark.parametrize(
    "cambios, dias",
    [
        # A2 empezó hace 25 días.
        ([("pausada", -20), ("activa", -5)], 10),
        ([("pausada", -30), ("activa", -20)], 20),  # empezó durante la pausa
        ([("pausada", -50), ("activa", -30)], 25),  # la pausa acabó antes
        ([("pausada", -20), ("activa", -15), ("pausada", -10), ("activa", -4)], 14),
        ([("colocada", -20), ("activa", -5)], 10),
        ([("pausada", -20), ("colocada", -10), ("activa", -5)], 10),
        ([("pausada", -8), ("activa", -8)], 25),  # el mismo día
        ([("pausada", -20)], 5),  # sigue en pausa
    ],
)
def test_los_dias_parada_no_cuentan(plan, cambios, dias):
    poner(plan, {"A1": ("hecha", -30, -25), "A2": ("en_curso", -25, None)})
    poner_estados(plan, *cambios)
    progreso = ver(plan)
    paso = progreso["pasos_en_curso"][0]
    assert paso["dias"] == dias
    # El recorrido dice lo mismo.
    detalle = plan.api.get(f"/api/clientas/{plan.cliente_id}/recorrido").json()
    tareas = [t for fase in detalle["fases"] for t in fase["tareas"]]
    assert [t["dias_en_curso"] for t in tareas if t["estado"] == "en_curso"] == [dias]
    if progreso["estado"] == "activa":
        assert paso["dias_retraso"] == max(dias - DIAS_ESPERADOS["A2"], 0)
        # El último hito es A1, que acabó el mismo día en que empezó A2.
        assert progreso["ritmo"]["tramo"]["dias"] == dias


def test_una_pausa_cambia_el_ritmo(plan):
    poner(plan, {"A1": ("hecha", -30, -25), "A2": ("en_curso", -25, None)})
    assert ver(plan)["ritmo"]["resultado"] == "empujon"
    poner_estados(plan, ("pausada", -20), ("activa", -3))
    assert ver(plan)["ritmo"]["resultado"] == "bien"


def test_colocada_antes_de_empezar_el_paso_no_da_dias_negativos(plan):
    poner(plan, {"A1": ("hecha", -30, -5), "A2": ("en_curso", -5, None)})
    respuesta = plan.api.patch(
        f"/api/clientas/{plan.cliente_id}/estado",
        json={"estado": "colocada", "fecha": dia(-10).isoformat()},
    )
    assert respuesta.status_code == 200
    detalle = plan.api.get(f"/api/clientas/{plan.cliente_id}/recorrido").json()
    assert detalle["fases"][0]["tareas"][1]["dias_en_curso"] == 0


def test_andrea_solo_lleva_los_dias_que_estuvo_activa(cliente):
    """De los datos de prueba: 45 días en el paso y 40 en pausa."""
    with conectar() as db:
        andrea = db.execute(
            "SELECT id FROM cliente WHERE crm_id = 'CRM-0009'"
        ).fetchone()[0]
    progreso = cliente.get(f"/api/clientas/{andrea}/progreso").json()
    assert progreso["pasos_en_curso"][0]["dias"] == 5


# --- Qué tiempos ve la profe (#66) ---


def ver_como_profe(plan):
    r = plan.api.get(f"/api/clientas/{plan.cliente_id}/progreso?vista=profe")
    assert r.status_code == 200
    return r.json()


def ensenar_tiempos(*pasos):
    with conectar() as db:
        db.execute(
            "UPDATE paso SET tiempos_visibles = true WHERE nombre = ANY(%s)",
            ([PREFIJO + p for p in pasos],),
        )


def test_con_los_tiempos_visibles_ve_lo_mismo_que_el_admin(plan):
    poner(plan, A2_EN_CURSO)
    ensenar_tiempos("A2")
    progreso = ver_como_profe(plan)
    assert progreso == ver(plan)
    assert progreso["ritmo"]["tramo"]["normal"]
    assert avisos(progreso) == [("paso_con_retraso", "A2")]


def test_sin_los_tiempos_visibles_no_recibe_ninguno(plan):
    poner(plan, A2_EN_CURSO)
    progreso, admin = ver_como_profe(plan), ver(plan)
    paso = progreso["pasos_en_curso"][0]
    assert paso["nombre"] == PREFIJO + "A2"
    assert paso["dias"] is paso["dias_esperados"] is paso["dias_retraso"] is None
    assert progreso["ritmo"] is None
    # En lugar del retraso, que ya puede hacerlo, como si fuera a tiempo.
    assert avisos(progreso) == [("paso_disponible", "A2")]
    # Lo demás no cambia, y el admin lo sigue viendo todo.
    for campo in ("estado", "pasos_hechos", "pasos_total", "fase_actual"):
        assert progreso[campo] == admin[campo]
    assert admin["ritmo"]["resultado"] != "sin-datos"
    assert avisos(admin) == [("paso_con_retraso", "A2")]


@pytest.mark.parametrize(
    ("visibles", "dias_visibles", "hay_ritmo"),
    [(["B2", "C1"], [True, True], True), (["B2"], [True, False], False)],
    ids=["los dos", "solo uno"],
)
def test_con_dos_pasos_a_la_vez_basta_uno_para_ocultar_el_ritmo(
    plan, visibles, dias_visibles, hay_ritmo
):
    poner(plan, B2_Y_C)
    ensenar_tiempos(*visibles)
    progreso = ver_como_profe(plan)
    assert [p["dias"] is not None for p in progreso["pasos_en_curso"]] == dias_visibles
    assert (progreso["ritmo"] is not None) == hay_ritmo


def test_un_rechazo_se_avisa_aunque_no_vea_los_tiempos(plan):
    poner(plan, A2_EN_CURSO)
    subir_documento(plan, "A2", "rechazado", 1)
    assert avisos(ver_como_profe(plan)) == [("documento_rechazado", "A2")]


def test_en_pausa_la_profe_no_recibe_ritmo_ni_avisos(plan):
    poner(plan, A2_EN_CURSO)
    ensenar_tiempos("A2")
    cambiar_clienta(plan, "pausada")
    progreso = ver_como_profe(plan)
    assert progreso["ritmo"] is None and progreso["avisos"] == []


def test_sin_pasos_en_curso_no_hay_ritmo_para_la_profe(plan):
    with conectar() as db:
        db.execute("DELETE FROM asignacion WHERE id = %s", (plan.asignacion_id,))
    assert ver_como_profe(plan)["ritmo"] is None
