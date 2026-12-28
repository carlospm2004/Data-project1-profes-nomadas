"""Tests de la API de preguntas frecuentes (backend/app/preguntas.py)."""

import pytest

from tests.conftest import PREFIJO, conectar

RUTA = "/api/preguntas"
NO_EXISTE = f"{RUTA}/999999"


@pytest.fixture
def pasos(cliente):
    """Una fase con dos pasos, A y B. Al acabar se borran todas las preguntas de prueba."""
    with conectar() as db:
        fase_id = db.execute(
            "INSERT INTO fase (nombre) VALUES (%s) RETURNING id", (PREFIJO + "Fase",)
        ).fetchone()[0]
        ids = {
            nombre: db.execute(
                "INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de)"
                " VALUES (%s, %s, %s, 'marcar', 'profe') RETURNING id",
                (fase_id, orden, PREFIJO + nombre),
            ).fetchone()[0]
            for orden, nombre in enumerate(["A", "B"], start=1)
        }
        antes = db.execute("SELECT id, orden FROM faq").fetchall()
    yield ids
    with conectar() as db:
        db.execute("DELETE FROM faq WHERE pregunta LIKE %s", (PREFIJO + "%",))
        # Las generales de los datos de prueba vuelven a su número.
        for pregunta_id, orden in antes:
            db.execute("UPDATE faq SET orden = %s WHERE id = %s", (orden, pregunta_id))


def crear(cliente, pregunta, paso_id=None, **datos):
    r = cliente.post(
        RUTA,
        json={
            "pregunta": PREFIJO + pregunta,
            "respuesta": "Sí.",
            "paso_id": paso_id,
            **datos,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def editar(cliente, pregunta, **cambios):
    r = cliente.patch(f"{RUTA}/{pregunta['id']}", json=cambios)
    assert r.status_code == 200, r.text
    return r.json()


def en_orden(cliente, paso_id):
    """Las preguntas del paso (o las generales de prueba), con su posición."""
    return [
        (p["pregunta"].removeprefix(PREFIJO), p["orden"])
        for p in cliente.get(RUTA).json()
        if p["paso_id"] == paso_id and p["pregunta"].startswith(PREFIJO)
    ]


def retirar(paso_id):
    with conectar() as db:
        db.execute("UPDATE paso SET retirado_en = now() WHERE id = %s", (paso_id,))


# --- Listado ------------------------------------------------------------------


def test_listar_primero_las_generales(cliente, pasos):
    crear(cliente, "De B", pasos["B"])
    crear(cliente, "De A", pasos["A"])
    crear(cliente, "General")
    r = cliente.get(RUTA)
    assert r.status_code == 200
    preguntas = r.json()
    son_generales = [p["paso_id"] is None for p in preguntas]
    assert son_generales == sorted(son_generales, reverse=True)
    de_prueba = [p for p in preguntas if p["pregunta"].startswith(PREFIJO)]
    assert [(p["pregunta"], p["paso"], p["fase"]) for p in de_prueba] == [
        (PREFIJO + "General", None, None),
        (PREFIJO + "De A", PREFIJO + "A", PREFIJO + "Fase"),
        (PREFIJO + "De B", PREFIJO + "B", PREFIJO + "Fase"),
    ]


def test_el_listado_lleva_las_ocultas(cliente, pasos):
    crear(cliente, "Oculta", pasos["A"], activa=False)
    ocultas = [p["pregunta"] for p in cliente.get(RUTA).json() if not p["activa"]]
    assert PREFIJO + "Oculta" in ocultas


def test_las_de_un_paso_retirado_salen_marcadas(cliente, pasos):
    """Alguna clienta lo conserva, así que hay que poder ocultarlas."""
    pregunta = crear(cliente, "Retirada", pasos["A"])
    assert pregunta["paso_retirado"] is False
    retirar(pasos["A"])
    assert editar(cliente, pregunta, activa=False)["paso_retirado"] is True


def test_pasos_para_elegir(cliente, pasos):
    retirar(pasos["B"])
    r = cliente.get(f"{RUTA}/pasos")
    assert r.status_code == 200
    de_prueba = [p for p in r.json() if p["nombre"].startswith(PREFIJO)]
    assert [(p["id"], p["fase"]) for p in de_prueba] == [(pasos["A"], PREFIJO + "Fase")]


# --- Alta ---------------------------------------------------------------------


def test_crear_general(cliente, pasos):
    nueva = crear(cliente, "  ¿Cuánto cuesta?  ")
    assert nueva["pregunta"] == PREFIJO + "  ¿Cuánto cuesta?"
    assert (nueva["paso_id"], nueva["paso"], nueva["activa"]) == (None, None, True)
    generales = [p for p in cliente.get(RUTA).json() if p["paso_id"] is None]
    assert generales[-1]["id"] == nueva["id"]  # la última


def test_crear_en_una_posicion(cliente, pasos):
    crear(cliente, "Uno", pasos["A"])
    crear(cliente, "Dos", pasos["A"])
    assert crear(cliente, "Nueva", pasos["A"], orden=2)["orden"] == 2
    assert en_orden(cliente, pasos["A"]) == [("Uno", 1), ("Nueva", 2), ("Dos", 3)]


def test_una_posicion_de_mas_es_la_ultima(cliente, pasos):
    crear(cliente, "Uno", pasos["A"])
    assert crear(cliente, "Dos", pasos["A"], orden=99999)["orden"] == 2


@pytest.mark.parametrize(
    ("cambio", "mensaje"),
    [
        ({"pregunta": "  "}, "La pregunta no puede estar vacía."),
        ({"respuesta": ""}, "La respuesta no puede estar vacía."),
        (
            {"paso_id": 999999},
            "El paso elegido no existe o ya no está en la plantilla.",
        ),
    ],
)
def test_crear_con_un_dato_no_valido(cliente, pasos, cambio, mensaje):
    datos = {"pregunta": PREFIJO + "¿?", "respuesta": "Sí."} | cambio
    r = cliente.post(RUTA, json=datos)
    assert (r.status_code, r.json()["detail"]) == (422, mensaje)


def test_crear_sin_respuesta_o_con_posicion_cero(cliente, pasos):
    assert cliente.post(RUTA, json={"pregunta": PREFIJO + "¿?"}).status_code == 422
    datos = {"pregunta": PREFIJO + "¿?", "respuesta": "Sí.", "orden": 0}
    assert cliente.post(RUTA, json=datos).status_code == 422


def test_crear_en_un_paso_retirado(cliente, pasos):
    retirar(pasos["A"])
    datos = {"pregunta": PREFIJO + "¿?", "respuesta": "Sí.", "paso_id": pasos["A"]}
    assert cliente.post(RUTA, json=datos).status_code == 422


# --- Edición ------------------------------------------------------------------


def test_editar_solo_lo_que_se_envia(cliente, pasos):
    pregunta = crear(cliente, "Uno", pasos["A"])
    nueva = editar(cliente, pregunta, respuesta="No.")
    assert nueva == {**pregunta, "respuesta": "No."}
    assert editar(cliente, pregunta) == nueva


def test_ocultar_y_volver_a_mostrar(cliente, pasos):
    pregunta = crear(cliente, "Uno", pasos["A"])
    assert editar(cliente, pregunta, activa=False)["activa"] is False
    assert editar(cliente, pregunta, activa=True) == pregunta


@pytest.mark.parametrize(
    ("orden", "queda"),
    [(1, ["Tres", "Uno", "Dos"]), (2, ["Uno", "Tres", "Dos"])],
)
def test_ordenar_recoloca_las_demas(cliente, pasos, orden, queda):
    crear(cliente, "Uno", pasos["A"])
    crear(cliente, "Dos", pasos["A"])
    tres = crear(cliente, "Tres", pasos["A"])
    editar(cliente, tres, orden=orden)
    assert en_orden(cliente, pasos["A"]) == [
        (nombre, posicion) for posicion, nombre in enumerate(queda, start=1)
    ]


def test_cambiar_de_sitio(cliente, pasos):
    crear(cliente, "Ya en B", pasos["B"])
    pregunta = crear(cliente, "Viaja", pasos["A"])
    crear(cliente, "Se queda", pasos["A"])
    editar(cliente, pregunta, paso_id=pasos["B"])
    assert en_orden(cliente, pasos["A"]) == [("Se queda", 1)]
    assert en_orden(cliente, pasos["B"]) == [("Ya en B", 1), ("Viaja", 2)]
    general = editar(cliente, pregunta, paso_id=None, orden=1)
    assert (general["paso_id"], general["orden"]) == (None, 1)


@pytest.mark.parametrize(
    "cambio",
    [
        {"pregunta": None},
        {"respuesta": " "},
        {"activa": None},
        {"paso_id": 999999},
        {"orden": 0},
    ],
)
def test_editar_con_un_dato_no_valido(cliente, pasos, cambio):
    pregunta = crear(cliente, "Uno", pasos["A"])
    r = cliente.patch(f"{RUTA}/{pregunta['id']}", json=cambio)
    assert r.status_code == 422
    assert editar(cliente, pregunta) == pregunta  # no ha cambiado nada


def test_editar_una_que_no_existe(cliente):
    r = cliente.patch(NO_EXISTE, json={"activa": False})
    assert (r.status_code, r.json()["detail"]) == (404, "La pregunta no existe.")


# --- Borrado ------------------------------------------------------------------


def test_borrar_no_deja_hueco(cliente, pasos):
    uno = crear(cliente, "Uno", pasos["A"])
    crear(cliente, "Dos", pasos["A"])
    assert cliente.delete(f"{RUTA}/{uno['id']}").status_code == 204
    assert en_orden(cliente, pasos["A"]) == [("Dos", 1)]


def test_borrar_una_que_no_existe(cliente):
    assert cliente.delete(NO_EXISTE).status_code == 404
