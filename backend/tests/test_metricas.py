"""Tests de las métricas del panel (docs/metricas.md), con resultados calculados a mano.

Cada test crea sus clientas con un responsable de prueba y pide las métricas
filtrando por él, para que no cuenten las clientas de los datos de prueba.

Perfil de prueba, con una sola fase y hitos y plazos propios:
    A  hito H1 · 5 días esperados  · depende de la profe
    B  subir   · 10 días esperados · depende de la profe
    C  hito H2 · 3 días esperados  · depende del equipo
    D  20 días esperados           · depende de un tercero
    plazo H1 → H2: p75 = 10 días, p90 = 20 días, con 5 profes
"""

from types import SimpleNamespace

import pytest

from tests.conftest import PREFIJO, conectar

PASOS = {
    "A": ("marcar", "profe", 5, "H1"),
    "B": ("subir", "profe", 10, None),
    "C": ("marcar", "equipo", 3, "H2"),
    "D": ("marcar", "externo", 20, None),
}


@pytest.fixture
def panel(cliente):
    """Un responsable, un perfil y unos plazos de prueba; se borra todo al acabar."""
    with conectar() as db:
        responsable = db.execute(
            "INSERT INTO usuario (auth_uid, rol, nombre) VALUES (%s, 'admin', %s)"
            " RETURNING id",
            (PREFIJO + "responsable", PREFIJO + "Responsable"),
        ).fetchone()[0]
        perfil_id, programa, origen, destino = db.execute(
            "INSERT INTO perfil (nombre, programa_id, pais_origen_id, pais_destino_id)"
            " SELECT %s, programa_id, pais_origen_id, pais_destino_id FROM perfil"
            " WHERE nombre = 'Crèche · España → Irlanda'"
            " RETURNING id, programa_id, pais_origen_id, pais_destino_id",
            (PREFIJO + "Perfil métricas",),
        ).fetchone()
        fase = db.execute(
            "INSERT INTO fase (nombre) VALUES (%s) RETURNING id", (PREFIJO + "Fase",)
        ).fetchone()[0]
        db.execute(
            "INSERT INTO perfil_fase (perfil_id, fase_id, orden) VALUES (%s, %s, 1)",
            (perfil_id, fase),
        )
        hitos = {
            hito: db.execute(
                "INSERT INTO hito (nombre, orden) VALUES (%s, %s) RETURNING id",
                (PREFIJO + hito, orden),
            ).fetchone()[0]
            for hito, orden in (("H1", 201), ("H2", 202))
        }
        db.execute(
            "INSERT INTO duracion_normal (programa_id, hito_desde_id, hito_hasta_id,"
            " dias_p25, dias_mediana, dias_p75, dias_p90, muestras)"
            " VALUES (%s, %s, %s, 2, 5, 10, 20, 5)",
            (programa, hitos["H1"], hitos["H2"]),
        )
        for orden, (nombre, (tipo, depende, dias, hito)) in enumerate(
            PASOS.items(), start=1
        ):
            db.execute(
                "INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de,"
                " dias_esperados, hito_id) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                (
                    fase,
                    orden,
                    PREFIJO + nombre,
                    tipo,
                    depende,
                    dias,
                    hito and hitos[hito],
                ),
            )
    datos = SimpleNamespace(
        api=cliente,
        responsable=responsable,
        perfil_id=perfil_id,
        destino=(programa, origen, destino),
        clientas=[],
    )
    try:
        yield datos
    finally:
        # El perfil, la fase y los pasos los borra la fixture «cliente».
        ids = [c.id for c in datos.clientas]
        with conectar() as db:
            db.execute("DELETE FROM asignacion WHERE cliente_id = ANY(%s)", (ids,))
            db.execute("DELETE FROM cliente WHERE id = ANY(%s)", (ids,))
            db.execute("DELETE FROM usuario WHERE id = %s", (responsable,))
            hitos_ids = list(hitos.values())
            db.execute(
                "UPDATE paso SET hito_id = NULL WHERE hito_id = ANY(%s)", (hitos_ids,)
            )
            db.execute(
                "DELETE FROM duracion_normal WHERE hito_desde_id = ANY(%s)",
                (hitos_ids,),
            )
            db.execute("DELETE FROM hito WHERE id = ANY(%s)", (hitos_ids,))


def nueva(panel, nombre, tareas, estado="activa", alta=100, asignar=True, hace=0):
    """Una clienta del responsable de prueba, con el perfil asignado hace `alta` días
    y sus tareas como se indica: {"A": ("hecha", -30, -20), "B": ("en_curso", -20)}.
    Las que no se indican quedan pendientes."""
    with conectar() as db:
        cliente_id = db.execute(
            "INSERT INTO cliente (programa_id, pais_origen_id, pais_destino_id,"
            " responsable_id, fecha_alta) VALUES (%s, %s, %s, %s, current_date - %s)"
            " RETURNING id",
            (*panel.destino, panel.responsable, alta),
        ).fetchone()[0]
        db.execute(
            "INSERT INTO cliente_contacto (cliente_id, nombre, apellidos, email)"
            " VALUES (%s, %s, 'Prueba', %s)",
            (cliente_id, nombre, f"{nombre.lower()}.{cliente_id}@test.invalid"),
        )
        db.execute(
            "INSERT INTO cambio_estado (cliente_id, estado, fecha)"
            " VALUES (%s, 'activa', current_date - %s)",
            (cliente_id, alta),
        )
    clienta = SimpleNamespace(id=cliente_id, nombre=f"{nombre} Prueba", tareas={})
    panel.clientas.append(clienta)
    if not asignar:
        cambiar_estado(clienta, estado, hace)
        return clienta
    respuesta = panel.api.post(
        f"/api/clientas/{cliente_id}/asignaciones", json={"perfil_id": panel.perfil_id}
    )
    assert respuesta.status_code == 201
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_inicio = current_date - %s WHERE cliente_id = %s",
            (alta, cliente_id),
        )
        filas = db.execute(
            "SELECT p.nombre, t.id FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id"
            " JOIN asignacion a ON a.id = t.asignacion_id WHERE a.cliente_id = %s",
            (cliente_id,),
        ).fetchall()
        clienta.tareas = {n.removeprefix(PREFIJO): t for n, t in filas}
        for paso, tarea_id in clienta.tareas.items():
            estado_tarea, inicio, fin = (*tareas.get(paso, ("pendiente",)), None, None)[
                :3
            ]
            db.execute(
                "UPDATE tarea_cliente SET estado = %s,"
                " fecha_inicio = current_date + %s::int, fecha_fin = current_date + %s::int,"
                " fecha_registro = CASE WHEN %s = 'hecha' THEN now() END WHERE id = %s",
                (estado_tarea, inicio, fin, estado_tarea, tarea_id),
            )
    cambiar_estado(clienta, estado, hace)
    return clienta


def cambiar_estado(clienta, estado, hace=0):
    """Como lo haría la API: el estado de hoy y su cambio, con fecha. Al colocarla o
    darla de baja, su recorrido se cierra."""
    if estado == "activa" and not hace:
        return
    with conectar() as db:
        db.execute("UPDATE cliente SET estado = %s WHERE id = %s", (estado, clienta.id))
        db.execute(
            "INSERT INTO cambio_estado (cliente_id, estado, fecha)"
            " VALUES (%s, %s, current_date - %s)",
            (clienta.id, estado, hace),
        )
        if estado in ("colocada", "baja"):
            db.execute(
                "UPDATE asignacion SET fecha_fin = greatest(fecha_inicio, current_date - %s)"
                " WHERE cliente_id = %s AND fecha_fin IS NULL",
                (hace, clienta.id),
            )


def documento(clienta, paso, estado="pendiente", subido=0, revisado=None):
    """Un documento de la clienta para ese paso, subido hace `subido` días."""
    with conectar() as db:
        db.execute(
            "INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket,"
            " nombre_original, tipo_mime, tamano_bytes, subido_en, estado,"
            " revisado_por, revisado_en)"
            " VALUES (%s, %s, 'prueba/doc.pdf', 'doc.pdf', 'application/pdf', 10,"
            " now() - make_interval(days => %s), %s, %s,"
            " now() - make_interval(days => %s))",
            (
                clienta.id,
                clienta.tareas[paso],
                subido,
                estado,
                1 if revisado is not None else None,
                revisado,
            ),
        )


def metricas(panel, **filtros):
    respuesta = panel.api.get(
        "/api/metricas", params={"responsable_id": panel.responsable, **filtros}
    )
    assert respuesta.status_code == 200
    return respuesta.json()


# --- Filtros ---


def test_sin_clientas_no_falla(panel):
    datos = metricas(panel)
    assert datos["clientas"] == 0
    assert datos["hoy"] == {
        "necesitan_empujon": [],
        "pasos_con_retraso": [],
        "documentos_por_revisar": 0,
        "dias_en_revisar": {"dias": None, "muestras": 0},
        "espera": {"profe": 0, "equipo": 0, "externo": 0},
    }


def test_los_filtros_se_combinan(panel):
    nueva(panel, "Ana", {"A": ("en_curso", -1)})
    programa, _, destino = panel.destino
    assert metricas(panel)["clientas"] == 1
    assert (
        metricas(panel, programa_id=programa, pais_destino_id=destino)["clientas"] == 1
    )
    assert metricas(panel, pais_destino_id=999999)["clientas"] == 0


@pytest.mark.parametrize("filtro", ["programa_id", "pais_destino_id", "responsable_id"])
def test_un_filtro_que_no_es_un_numero_da_error(panel, filtro):
    respuesta = panel.api.get("/api/metricas", params={filtro: "uno"})
    assert respuesta.status_code == 422


# --- Bloque 1: a quién atender hoy ---


def test_necesitan_un_empujon_las_que_superan_el_p90(panel):
    # Desde H1 (A) hasta H2 (C): p90 = 20 días.
    lenta = nueva(panel, "Ana", {"A": ("hecha", -40, -25), "B": ("en_curso", -25)})
    nueva(panel, "Bea", {"A": ("hecha", -10, -5), "B": ("en_curso", -5)})
    assert metricas(panel)["hoy"]["necesitan_empujon"] == [
        {"cliente_id": lenta.id, "nombre": "Ana Prueba"}
    ]


def test_pasos_con_retraso(panel):
    # B espera 10 días: Ana lleva 25 (15 de retraso) y Bea 12 (2 de retraso).
    ana = nueva(panel, "Ana", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})
    bea = nueva(panel, "Bea", {"A": ("hecha", -15, -12), "B": ("en_curso", -12)})
    nueva(panel, "Cris", {"A": ("hecha", -10, -5), "B": ("en_curso", -5)})
    assert metricas(panel)["hoy"]["pasos_con_retraso"] == [
        {
            "cliente_id": ana.id,
            "nombre": "Ana Prueba",
            "tarea_id": ana.tareas["B"],
            "paso": PREFIJO + "B",
            "dias_retraso": 15,
        },
        {
            "cliente_id": bea.id,
            "nombre": "Bea Prueba",
            "tarea_id": bea.tareas["B"],
            "paso": PREFIJO + "B",
            "dias_retraso": 2,
        },
    ]


def test_con_el_documento_por_revisar_no_es_un_retraso_y_espera_el_equipo(panel):
    ana = nueva(panel, "Ana", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})
    documento(ana, "B")
    hoy = metricas(panel)["hoy"]
    assert hoy["pasos_con_retraso"] == []
    assert hoy["documentos_por_revisar"] == 1
    assert hoy["espera"] == {"profe": 0, "equipo": 1, "externo": 0}
    # La lista de clientas lo dice, para no marcarla con retraso.
    [clienta] = [c for c in panel.api.get("/api/clientas").json() if c["id"] == ana.id]
    [paso] = clienta["avance"]["pasos_en_curso"]
    assert (paso["dias_retraso"], paso["por_revisar"]) == (15, True)


def test_con_el_documento_rechazado_sigue_siendo_un_retraso(panel):
    ana = nueva(panel, "Ana", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})
    documento(ana, "B", estado="rechazado", subido=6, revisado=4)
    hoy = metricas(panel)["hoy"]
    assert [r["cliente_id"] for r in hoy["pasos_con_retraso"]] == [ana.id]
    assert hoy["espera"] == {"profe": 1, "equipo": 0, "externo": 0}


def test_de_quien_es_la_espera(panel):
    nueva(panel, "Ana", {"A": ("en_curso", -1)})
    nueva(
        panel,
        "Bea",
        {"A": ("hecha", -9, -8), "B": ("hecha", -8, -3), "C": ("en_curso", -3)},
    )
    nueva(panel, "Cris", {"A": ("hecha", -9, -8), "D": ("en_curso", -2)})
    assert metricas(panel)["hoy"]["espera"] == {"profe": 1, "equipo": 1, "externo": 1}


def test_solo_cuentan_las_activas(panel):
    for nombre, estado in (("Ana", "pausada"), ("Bea", "colocada"), ("Cris", "baja")):
        nueva(panel, nombre, {"A": ("hecha", -40, -30), "B": ("en_curso", -30)}, estado)
    hoy = metricas(panel)["hoy"]
    assert hoy["necesitan_empujon"] == []
    assert hoy["pasos_con_retraso"] == []
    assert hoy["espera"] == {"profe": 0, "equipo": 0, "externo": 0}


def test_documentos_por_revisar_son_los_de_la_cola_de_revision(panel):
    ana = nueva(panel, "Ana", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})
    documento(ana, "B")  # este sí: se puede revisar
    # Bea se colocó con el documento pendiente: ya no se puede revisar.
    bea = nueva(panel, "Bea", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})
    documento(bea, "B")
    cambiar_estado(bea, "colocada")
    # Un documento sin paso tampoco está en la cola.
    with conectar() as db:
        db.execute(
            "INSERT INTO documento (cliente_id, ruta_bucket, nombre_original, tipo_mime,"
            " tamano_bytes) VALUES (%s, 'prueba/otro.pdf', 'otro.pdf', 'application/pdf', 10)",
            (ana.id,),
        )
    cola = panel.api.get("/api/documentos", params={"estado": "pendiente"}).json()
    assert [d["cliente_id"] for d in cola if d["cliente_id"] in (ana.id, bea.id)] == [
        ana.id
    ]
    assert metricas(panel)["hoy"]["documentos_por_revisar"] == 1


def test_dias_en_revisar_con_pocos_documentos_solo_da_el_recuento(panel):
    ana = nueva(panel, "Ana", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})
    for dias in (1, 2, 3, 4):
        documento(ana, "B", estado="aceptado", subido=dias + 10, revisado=10)
    assert metricas(panel)["hoy"]["dias_en_revisar"] == {"dias": None, "muestras": 4}


def test_dias_en_revisar_es_la_mediana(panel):
    ana = nueva(panel, "Ana", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})
    # Tardamos 1, 2, 3, 4 y 10 días: la mediana es 3.
    for dias in (1, 2, 3, 4, 10):
        documento(ana, "B", estado="aceptado", subido=dias + 10, revisado=10)
    assert metricas(panel)["hoy"]["dias_en_revisar"] == {"dias": 3.0, "muestras": 5}


# --- Bloque 2: cómo va el proceso ---


def test_clientas_por_estado(panel):
    for nombre, estado in (
        ("Ana", "activa"),
        ("Bea", "activa"),
        ("Cris", "pausada"),
        ("Dora", "colocada"),
        ("Eva", "baja"),
    ):
        nueva(panel, nombre, {"A": ("en_curso", -1)}, estado)
    assert metricas(panel)["proceso"]["por_estado"] == {
        "activa": 2,
        "pausada": 1,
        "colocada": 1,
        "baja": 1,
    }


def test_clientas_por_ritmo(panel):
    # Desde H1: p75 = 10 días y p90 = 20 días.
    nueva(panel, "Ana", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})  # empujón
    nueva(panel, "Bea", {"A": ("hecha", -20, -15), "B": ("en_curso", -15)})  # lenta
    nueva(panel, "Cris", {"A": ("hecha", -10, -5), "B": ("en_curso", -5)})  # bien
    nueva(panel, "Dora", {"A": ("en_curso", -3)})  # sin datos: aún no ha hecho H1
    nueva(panel, "Eva", {"A": ("hecha", -30, -25)}, "pausada")  # no cuenta
    assert metricas(panel)["proceso"]["por_ritmo"] == {
        "bien": 1,
        "lento": 1,
        "empujon": 1,
        "con_datos": 3,
        "sin_datos": 1,
    }


def test_clientas_por_fase_y_sin_perfil(panel):
    nueva(panel, "Ana", {"A": ("en_curso", -1)})
    nueva(panel, "Bea", {"A": ("hecha", -5, -3), "B": ("en_curso", -3)}, "pausada")
    # Ya lo ha hecho todo: no está en ninguna fase.
    nueva(panel, "Cris", {p: ("hecha", -9, -8) for p in PASOS})
    nueva(panel, "Dora", {}, asignar=False)
    nueva(panel, "Eva", {}, "baja", asignar=False)  # de baja: no le falta perfil
    proceso = metricas(panel)["proceso"]
    assert [(f["fase"], f["clientas"]) for f in proceso["por_fase"]] == [
        (PREFIJO + "Fase", 2)
    ]
    assert proceso["sin_perfil"] == 1


HECHOS_25_50_75_100_0 = [
    {"A": ("hecha", -9, -8)},
    {"A": ("hecha", -9, -8), "B": ("hecha", -8, -7)},
    {"A": ("hecha", -9, -8), "B": ("hecha", -8, -7), "C": ("hecha", -7, -6)},
    {p: ("hecha", -9, -8) for p in PASOS},
    {"A": ("en_curso", -1)},
]


def test_avance_medio_con_pocos_recorridos_solo_da_el_recuento(panel):
    for numero, tareas in enumerate(HECHOS_25_50_75_100_0[:4]):
        nueva(panel, f"Clienta{numero}", tareas)
    proceso = metricas(panel)["proceso"]
    assert proceso["avance_por_perfil"] == [
        {
            "id": panel.perfil_id,
            "nombre": PREFIJO + "Perfil métricas",
            "porcentaje": None,
            "clientas": 4,
        }
    ]


def test_avance_medio_por_perfil_y_por_fase(panel):
    for numero, tareas in enumerate(HECHOS_25_50_75_100_0):
        nueva(panel, f"Clienta{numero}", tareas)
    # Una omitida no cuenta: A hecha y B omitida es 1 de 3 (33,3 %).
    nueva(panel, "Omite", {"A": ("hecha", -9, -8), "B": ("omitida",)})
    # (25 + 50 + 75 + 100 + 0 + 33,3) / 6 = 47,2 %
    proceso = metricas(panel)["proceso"]
    assert [(a["porcentaje"], a["clientas"]) for a in proceso["avance_por_perfil"]] == [
        (47.2, 6)
    ]
    # El perfil tiene una sola fase: su avance es el mismo.
    assert [(a["porcentaje"], a["clientas"]) for a in proceso["avance_por_fase"]] == [
        (47.2, 6)
    ]


def test_donde_se_atascan(panel):
    nueva(panel, "Ana", {"A": ("hecha", -30, -25), "B": ("en_curso", -25)})  # retraso
    nueva(panel, "Bea", {"A": ("hecha", -9, -5), "B": ("en_curso", -5)})
    nueva(panel, "Cris", {"A": ("hecha", -9, -8), "D": ("en_curso", -2)})
    atascos = metricas(panel)["proceso"]["atascos"]
    assert [(a["paso"], a["en_curso"], a["con_retraso"]) for a in atascos] == [
        (PREFIJO + "B", 2, 1),
        (PREFIJO + "D", 1, 0),
    ]
    assert {a["fase"] for a in atascos} == {PREFIJO + "Fase"}


def test_tiempo_por_paso(panel):
    # A tardó 2, 4, 6, 8 y 10 días: mediana 6, p75 8 y p90 9,2.
    for dias in (2, 4, 6, 8, 10):
        nueva(panel, f"Tarda{dias}", {"A": ("hecha", -20, -20 + dias)})
    tiempos = metricas(panel)["proceso"]["tiempo_por_paso"]
    assert [t for t in tiempos if t["paso"] == PREFIJO + "A"] == [
        {
            "paso_id": tiempos[0]["paso_id"],
            "paso": PREFIJO + "A",
            "fase": PREFIJO + "Fase",
            "dias_esperados": 5,
            "mediana": 6.0,
            "p75": 8.0,
            "p90": 9.2,
            "muestras": 5,
        }
    ]


def test_tiempo_por_paso_sin_pausas_y_con_las_versiones_anteriores(panel):
    clientas = [
        nueva(panel, f"Clienta{n}", {"A": ("hecha", -20, -10)}) for n in range(5)
    ]
    # Estuvieron 4 días en pausa mientras hacían A: tardaron 6 días, no 10.
    for clienta in clientas:
        cambiar_estado(clienta, "pausada", hace=18)
        cambiar_estado(clienta, "activa", hace=14)
    # Al editar A, las tareas hechas pasan a una copia: siguen contando con A,
    # comparadas con los días esperados de ahora.
    respuesta = panel.api.patch(
        f"/api/pasos/{id_del_paso(panel, 'A')}",
        json={"dias_esperados": 7, "clientas": []},
    )
    assert respuesta.status_code == 200
    tiempo = next(
        t
        for t in metricas(panel)["proceso"]["tiempo_por_paso"]
        if t["paso"] == PREFIJO + "A"
    )
    assert (tiempo["mediana"], tiempo["dias_esperados"], tiempo["muestras"]) == (
        6.0,
        7,
        5,
    )


def id_del_paso(panel, nombre):
    with conectar() as db:
        return db.execute(
            "SELECT id FROM paso WHERE nombre = %s AND version_de IS NULL",
            (PREFIJO + nombre,),
        ).fetchone()[0]


# --- Bloque 3: resultados ---


def resultados(panel):
    return metricas(panel)["resultados"]


def test_colocadas_a_los_3_6_y_12_meses(panel):
    # Cinco empezaron hace 100 días: más de 3 meses, menos de 6.
    nueva(panel, "Ana", {}, "colocada", alta=100, hace=40)  # a los 60 días: a tiempo
    nueva(panel, "Bea", {}, "colocada", alta=100, hace=20)  # a los 80 días: a tiempo
    nueva(panel, "Cris", {}, "colocada", alta=100, hace=5)  # a los 95 días: tarde
    nueva(panel, "Dora", {"A": ("en_curso", -1)}, alta=100)
    nueva(panel, "Eva", {"A": ("en_curso", -1)}, alta=100)
    # Empezó hace un mes: aún no ha tenido tiempo y no cuenta.
    nueva(panel, "Fe", {}, "colocada", alta=30, hace=1)
    assert resultados(panel)["colocadas"] == [
        {"meses": 3, "clientas": 5, "colocadas": 2, "porcentaje": 40.0},
        {"meses": 6, "clientas": 0, "colocadas": 0, "porcentaje": None},
        {"meses": 12, "clientas": 0, "colocadas": 0, "porcentaje": None},
    ]


def test_como_terminan_los_recorridos(panel):
    nueva(panel, "Ana", {}, "colocada", hace=10)
    nueva(panel, "Bea", {}, "colocada", hace=10)
    helena = nueva(panel, "Helena", {}, "colocada", hace=30)
    cambiar_estado(helena, "baja", hace=5)  # colocada y luego baja: termina
    nueva(panel, "Dora", {}, "baja", hace=10)  # abandona
    nueva(panel, "Eva", {}, "baja", hace=10)  # abandona
    nueva(panel, "Fe", {"A": ("en_curso", -1)})  # sigue: no cuenta
    # Se colocó y volvió a activa: todavía no ha terminado, no cuenta.
    vuelve = nueva(panel, "Gema", {"A": ("en_curso", -1)})
    cambiar_estado(vuelve, "colocada", hace=20)
    cambiar_estado(vuelve, "activa", hace=10)
    assert resultados(panel)["como_terminan"] == {
        "clientas": 5,
        "terminan": 3,
        "abandonan": 2,
        "porcentaje_terminan": 60.0,
        "porcentaje_abandonan": 40.0,
    }


def test_como_terminan_con_pocas_solo_da_el_recuento(panel):
    nueva(panel, "Ana", {}, "colocada", hace=10)
    nueva(panel, "Bea", {}, "baja", hace=10)
    terminan = resultados(panel)["como_terminan"]
    assert (terminan["clientas"], terminan["porcentaje_terminan"]) == (2, None)


def test_cuando_y_en_que_paso_abandonan(panel):
    # Se dieron de baja a los 20, 30, 40, 50 y 60 días de empezar: mediana 40.
    for dias, en_curso in ((20, "B"), (30, "B"), (40, "D"), (50, "B"), (60, "D")):
        nueva(
            panel,
            f"Baja{dias}",
            {"A": ("hecha", -100, -90), en_curso: ("en_curso", -90)},
            "baja",
            alta=100,
            hace=100 - dias,
        )
    abandonos = resultados(panel)["abandonos"]
    assert abandonos["dias_hasta_la_baja"] == {"dias": 40.0, "muestras": 5}
    assert [(p["paso"], p["clientas"]) for p in abandonos["pasos"]] == [
        (PREFIJO + "B", 3),
        (PREFIJO + "D", 2),
    ]
    assert {p["fase"] for p in abandonos["pasos"]} == {PREFIJO + "Fase"}


def test_dias_hasta_colocarse_sin_las_pausas(panel):
    # Empezaron hace 100 días y se colocaron hace 10, 20, 30, 40 y 50: tardaron
    # 90, 80, 70, 60 y 50 días. Una estuvo 10 días en pausa: tardó 80, no 90.
    for numero, hace in enumerate((10, 20, 30, 40, 50)):
        clienta = nueva(panel, f"Clienta{numero}", {}, alta=100)
        if numero == 0:
            cambiar_estado(clienta, "pausada", hace=60)
            cambiar_estado(clienta, "activa", hace=50)
        cambiar_estado(clienta, "colocada", hace=hace)
    # 80, 80, 70, 60 y 50: mediana 70.
    assert resultados(panel)["dias_hasta_colocarse"] == {"dias": 70.0, "muestras": 5}


def test_si_se_coloca_dos_veces_cuenta_la_primera(panel):
    clienta = nueva(panel, "Ana", {}, alta=100)
    cambiar_estado(clienta, "colocada", hace=60)  # a los 40 días
    cambiar_estado(clienta, "activa", hace=50)
    cambiar_estado(clienta, "colocada", hace=1)  # a los 99 días: ya tarde
    datos = resultados(panel)
    assert datos["dias_hasta_colocarse"]["muestras"] == 1
    assert datos["colocadas"][0] == {
        "meses": 3,
        "clientas": 1,
        "colocadas": 1,
        "porcentaje": None,
    }
