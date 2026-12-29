"""Tests del seguimiento de tareas, con un perfil de prueba propio.

Fases del perfil (B y C van en paralelo):
    A: A1, A2 (bloqueante), A3  →  B: B1, B2, B3  y  C: C1  →  D: D1

El recorrido empezó hace 30 días. En los tests, una tarea se escribe como
(estado, inicio, fin), con las fechas en días respecto a hoy: -5 es hace 5 días.
"""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from types import SimpleNamespace

import pytest

from tests.conftest import PREFIJO, conectar

FASES = {
    "A": (1, ["A1", "A2", "A3"]),
    "B": (2, ["B1", "B2", "B3"]),
    "C": (2, ["C1"]),
    "D": (3, ["D1"]),
}
AL_EMPEZAR = {"A1": ("en_curso", -30, None)}
FASE_A_HECHA = {
    "A1": ("hecha", -30, -25),
    "A2": ("hecha", -25, -20),
    "A3": ("hecha", -20, -10),
}


@pytest.fixture
def recorrido(cliente):
    """Clienta temporal con el perfil de prueba asignado; se borra al acabar."""
    fases = {}
    with conectar() as db:
        perfil_id, *datos = db.execute(
            "INSERT INTO perfil (nombre, programa_id, pais_origen_id, pais_destino_id)"
            " SELECT %s, programa_id, pais_origen_id, pais_destino_id FROM perfil"
            " WHERE nombre = 'Crèche · España → Irlanda'"
            " RETURNING id, programa_id, pais_origen_id, pais_destino_id",
            (PREFIJO + "Perfil",),
        ).fetchone()
        for letra, (orden, pasos) in FASES.items():
            fases[letra] = db.execute(
                "INSERT INTO fase (nombre) VALUES (%s) RETURNING id",
                (PREFIJO + letra,),
            ).fetchone()[0]
            db.execute(
                "INSERT INTO perfil_fase (perfil_id, fase_id, orden) VALUES (%s, %s, %s)",
                (perfil_id, fases[letra], orden),
            )
            for posicion, nombre in enumerate(pasos, start=1):
                db.execute(
                    "INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de, bloqueante)"
                    " VALUES (%s, %s, %s, 'marcar', 'profe', %s)",
                    (fases[letra], posicion, PREFIJO + nombre, nombre == "A2"),
                )
        cliente_id = db.execute(
            "INSERT INTO cliente (programa_id, pais_origen_id, pais_destino_id)"
            " VALUES (%s, %s, %s) RETURNING id",
            datos,
        ).fetchone()[0]

    datos = SimpleNamespace(
        api=cliente, cliente_id=cliente_id, perfil_id=perfil_id, fases=fases
    )
    try:
        asignar(datos)
        with conectar() as db:
            db.execute(
                "UPDATE asignacion SET fecha_inicio = current_date - 30 WHERE id = %s",
                (datos.asignacion_id,),
            )
        poner(datos, AL_EMPEZAR)
        yield datos
    finally:
        # El perfil, las fases y los pasos los borra la fixture «cliente».
        with conectar() as db:
            db.execute("DELETE FROM asignacion WHERE cliente_id = %s", (cliente_id,))
            db.execute("DELETE FROM cliente WHERE id = %s", (cliente_id,))


def asignar(recorrido):
    respuesta = recorrido.api.post(
        f"/api/clientas/{recorrido.cliente_id}/asignaciones",
        json={"perfil_id": recorrido.perfil_id},
    )
    assert respuesta.status_code == 201
    recorrido.asignacion_id = respuesta.json()["asignacion_id"]
    with conectar() as db:
        filas = db.execute(
            "SELECT p.nombre, t.id FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id"
            " WHERE t.asignacion_id = %s",
            (recorrido.asignacion_id,),
        ).fetchall()
    recorrido.ids = {nombre.removeprefix(PREFIJO): id_ for nombre, id_ in filas}


def poner(recorrido, tareas):
    """Deja esas tareas como se indica y todas las demás pendientes."""
    with conectar() as db:
        for nombre, tarea_id in recorrido.ids.items():
            estado, inicio, fin = tareas.get(nombre, ("pendiente", None, None))
            db.execute(
                "UPDATE tarea_cliente SET estado = %s,"
                " fecha_inicio = current_date + %s::int, fecha_fin = current_date + %s::int,"
                " fecha_registro = CASE WHEN %s = 'hecha' THEN now() END WHERE id = %s",
                (estado, inicio, fin, estado, tarea_id),
            )


def leer(recorrido):
    """Las tareas que no están pendientes, escritas igual que en `poner`."""
    with conectar() as db:
        filas = db.execute(
            "SELECT p.nombre, t.estado, t.fecha_inicio - current_date,"
            " t.fecha_fin - current_date, t.fecha_registro IS NOT NULL"
            " FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id"
            " WHERE t.asignacion_id = %s",
            (recorrido.asignacion_id,),
        ).fetchall()
    tareas = {}
    for nombre, estado, inicio, fin, registrada in filas:
        assert registrada == (estado == "hecha")
        assert fin is None or estado in ("hecha", "omitida")
        if estado == "pendiente":
            assert inicio is None
        else:
            tareas[nombre.removeprefix(PREFIJO)] = (estado, inicio, fin)
    return tareas


def dia(dias):
    with conectar() as db:
        hoy: date = db.execute("SELECT current_date").fetchone()[0]
    return hoy + timedelta(days=dias)


def cambiar(recorrido, nombre, estado, dias=None):
    cuerpo = {"estado": estado}
    if dias is not None:
        cuerpo["fecha"] = dia(dias).isoformat()
    return recorrido.api.patch(f"/api/tareas/{recorrido.ids[nombre]}", json=cuerpo)


def comprobar_error(recorrido, respuesta, codigo, mensaje, antes):
    assert respuesta.status_code == codigo
    assert respuesta.json()["detail"] == mensaje
    assert leer(recorrido) == antes


def test_al_asignar_empieza_un_paso_por_cada_fase_paralela(recorrido):
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (recorrido.asignacion_id,),
        )
        db.execute(
            "UPDATE perfil_fase SET orden = 1 WHERE fase_id = %s",
            (recorrido.fases["C"],),
        )
    # El recorrido anterior está cerrado, pero el nuevo funciona con normalidad.
    asignar(recorrido)
    assert leer(recorrido) == {"A1": ("en_curso", 0, None), "C1": ("en_curso", 0, None)}
    assert cambiar(recorrido, "A1", "hecha").status_code == 200


def test_completar_devuelve_la_tarea_y_se_ve_en_el_recorrido(recorrido):
    respuesta = cambiar(recorrido, "A1", "hecha", -10)
    assert respuesta.status_code == 200
    datos = respuesta.json()
    assert datos.pop("fecha_registro") is not None
    assert datos == {
        "id": recorrido.ids["A1"],
        "estado": "hecha",
        "fecha_inicio": dia(-30).isoformat(),
        "fecha_fin": dia(-10).isoformat(),
        "posteriores_afectadas": [],
    }
    url = f"/api/clientas/{recorrido.cliente_id}/recorrido"
    primera, segunda, *_ = recorrido.api.get(url).json()["fases"][0]["tareas"]
    assert (primera["estado"], primera["fecha_fin"]) == ("hecha", dia(-10).isoformat())
    assert segunda["estado"] == "en_curso"
    assert segunda["fecha_inicio"] == dia(-10).isoformat()


# antes: cómo está el recorrido. despues: lo que cambia respecto a antes; None
# significa que la tarea vuelve a estar pendiente.
B_Y_C = {**FASE_A_HECHA, "B1": ("en_curso", -10, None), "C1": ("en_curso", -10, None)}
B2_Y_C = {**B_Y_C, "B1": ("hecha", -10, -6), "B2": ("en_curso", -6, None)}
FALTA_B3 = {
    **FASE_A_HECHA,
    "B1": ("hecha", -10, -8),
    "B2": ("hecha", -8, -7),
    "B3": ("en_curso", -7, None),
    "C1": ("hecha", -10, -2),
}
FALTA_D1 = {**FALTA_B3, "B3": ("hecha", -7, -5), "D1": ("en_curso", -2, None)}
A2_ADELANTADA = {**AL_EMPEZAR, "A2": ("hecha", -30, -5)}
A2_EN_CURSO = {"A1": ("hecha", -30, -20), "A2": ("en_curso", -20, None)}
A3_EN_CURSO = {**A2_EN_CURSO, "A2": ("hecha", -20, -9), "A3": ("en_curso", -9, None)}
A1_OMITIDA = {"A1": ("omitida", None, None), "A2": ("en_curso", -4, None)}
A2_SALTADA = {
    "A1": ("omitida", -30, -3),
    "A2": ("omitida", None, None),
    "A3": ("en_curso", -3, None),
}
A2_OMITIDA_ANTES = {**AL_EMPEZAR, "A2": ("omitida", None, None)}
CAMBIOS = {
    "completar sin fecha usa hoy": (
        *(AL_EMPEZAR, "A1", "hecha", None),
        {"A1": ("hecha", -30, 0), "A2": ("en_curso", 0, None)},
    ),
    "al acabar una fase empiezan las dos paralelas": (
        *(A3_EN_CURSO, "A3", "hecha", -3),
        {
            "A3": ("hecha", -9, -3),
            "B1": ("en_curso", -3, None),
            "C1": ("en_curso", -3, None),
        },
    ),
    "completar en una paralela no toca la otra": (
        *(B_Y_C, "B1", "hecha", -6),
        {"B1": ("hecha", -10, -6), "B2": ("en_curso", -6, None)},
    ),
    "la fase siguiente espera a todas las paralelas": (
        *(B2_Y_C, "C1", "hecha", -3),
        {"C1": ("hecha", -10, -3)},
    ),
    "y empieza el día en que acabó la última": (
        *(FALTA_B3, "B3", "hecha", -5),
        {"B3": ("hecha", -7, -5), "D1": ("en_curso", -2, None)},
    ),
    "el último paso no tiene siguiente": (
        *(FALTA_D1, "D1", "hecha", None),
        {"D1": ("hecha", -2, 0)},
    ),
    "omitir hace avanzar desde hoy": (
        *(AL_EMPEZAR, "A1", "omitida", None),
        {"A1": ("omitida", -30, 0), "A2": ("en_curso", 0, None)},
    ),
    "omitir con fecha: lo siguiente empieza ese día": (
        *(AL_EMPEZAR, "A1", "omitida", -4),
        {"A1": ("omitida", -30, -4), "A2": ("en_curso", -4, None)},
    ),
    "al omitir, lo siguiente no empieza antes de que acaben las paralelas": (
        *(FALTA_B3, "B3", "omitida", -5),
        {"B3": ("omitida", -7, -5), "D1": ("en_curso", -2, None)},
    ),
    "omitir una tarea frenada": (
        *(AL_EMPEZAR, "D1", "omitida", None),
        {"D1": ("omitida", None, None)},
    ),
    "adelantarse usa el inicio de la que está en curso": (
        *(AL_EMPEZAR, "A2", "hecha", -5),
        {"A2": ("hecha", -30, -5)},
    ),
    "adelantarse mira primero su fase": (
        *(B2_Y_C, "B3", "hecha", None),
        {"B3": ("hecha", -6, 0)},
    ),
    "adelantarse a otra fase usa el inicio más antiguo": (
        *(B2_Y_C, "D1", "hecha", None),
        {"D1": ("hecha", -10, 0)},
    ),
    "el recorrido salta lo ya hecho": (
        *(A2_ADELANTADA, "A1", "hecha", -10),
        {"A1": ("hecha", -30, -10), "A3": ("en_curso", -5, None)},
    ),
    "deshacer devuelve el siguiente a pendiente": (
        *(A2_EN_CURSO, "A1", "pendiente", None),
        {"A1": ("en_curso", -30, None), "A2": None},
    ),
    "deshacer no toca las hechas": (
        *(A3_EN_CURSO, "A1", "pendiente", None),
        {"A1": ("en_curso", -30, None), "A3": None},
    ),
    "deshacer devuelve las dos paralelas a pendiente": (
        *(B_Y_C, "A3", "pendiente", None),
        {"A3": ("en_curso", -20, None), "B1": None, "C1": None},
    ),
    "deshacer en una paralela no toca la otra": (
        *(B2_Y_C, "B1", "pendiente", None),
        {"B1": ("en_curso", -10, None), "B2": None},
    ),
    "deshacer una adelantada la deja pendiente": (
        *(A2_ADELANTADA, "A2", "pendiente", None),
        {"A2": None},
    ),
    "deshacer una omitida": (
        *(A1_OMITIDA, "A1", "pendiente", None),
        {"A1": ("en_curso", -30, None), "A2": None},
    ),
    "una omitida antes de empezar no cuenta para el inicio de la siguiente": (
        *(A2_OMITIDA_ANTES, "A1", "hecha", -10),
        {"A1": ("hecha", -30, -10), "A3": ("en_curso", -10, None)},
    ),
    "deshacer una omitida sin inicio usa el día en que se omitió la anterior": (
        *(A2_SALTADA, "A2", "pendiente", None),
        {"A2": ("en_curso", -3, None), "A3": None},
    ),
    "deshacer una omitida por adelantado la deja pendiente": (
        *(A2_OMITIDA_ANTES, "A2", "pendiente", None),
        {"A2": None},
    ),
}


@pytest.mark.parametrize(
    ("antes", "nombre", "estado", "dias", "despues"), CAMBIOS.values(), ids=CAMBIOS
)
def test_cambios(recorrido, antes, nombre, estado, dias, despues):
    poner(recorrido, antes)
    respuesta = cambiar(recorrido, nombre, estado, dias)
    assert respuesta.status_code == 200
    esperado = {**antes, **despues}
    assert leer(recorrido) == {n: t for n, t in esperado.items() if t}
    # La respuesta trae el estado final, no el que se pidió.
    final = esperado[nombre] or ("pendiente", None, None)
    assert respuesta.json()["estado"] == final[0]


def test_corregir_una_fecha_de_fin_cambia_el_inicio_de_la_siguiente(recorrido):
    assert cambiar(recorrido, "A1", "hecha").status_code == 200
    assert cambiar(recorrido, "A1", "pendiente").status_code == 200
    assert leer(recorrido) == AL_EMPEZAR
    assert cambiar(recorrido, "A1", "hecha", -20).status_code == 200
    assert leer(recorrido) == A2_EN_CURSO


@pytest.mark.parametrize("nombre", ["A3", "B1", "D1"])
def test_un_bloqueante_frena_todo_lo_que_va_detras(recorrido, nombre):
    poner(recorrido, A2_EN_CURSO)
    respuesta = cambiar(recorrido, nombre, "hecha")
    mensaje = "Antes hay que completar «[test] A2» (fase «[test] A»)."
    comprobar_error(recorrido, respuesta, 409, mensaje, A2_EN_CURSO)


def test_un_bloqueante_no_frena_la_fase_paralela(recorrido):
    with conectar() as db:
        db.execute(
            "UPDATE paso SET bloqueante = true WHERE fase_id = %s",
            (recorrido.fases["C"],),
        )
    poner(recorrido, B2_Y_C)
    mensaje = "Antes hay que completar «[test] C1» (fase «[test] C»)."
    comprobar_error(recorrido, cambiar(recorrido, "D1", "hecha"), 409, mensaje, B2_Y_C)
    assert cambiar(recorrido, "B3", "hecha").status_code == 200


def test_una_fase_quitada_del_perfil_frena_a_quien_la_conserva(recorrido):
    with conectar() as db:
        db.execute(
            "DELETE FROM perfil_fase WHERE fase_id = %s", (recorrido.fases["A"],)
        )
    mensaje = "Antes hay que completar «[test] A2» (fase «[test] A»)."
    respuesta = cambiar(recorrido, "B1", "hecha", -8)
    comprobar_error(recorrido, respuesta, 409, mensaje, AL_EMPEZAR)


@pytest.mark.parametrize("estado", ["hecha", "omitida"])
def test_deshacer_un_bloqueante_avisa_de_las_posteriores_hechas(recorrido, estado):
    a2 = FASE_A_HECHA["A2"] if estado == "hecha" else ("omitida", None, None)
    poner(recorrido, {**B2_Y_C, "A2": a2})
    respuesta = cambiar(recorrido, "A2", "pendiente")
    assert respuesta.status_code == 200
    assert respuesta.json()["posteriores_afectadas"] == [
        {"id": recorrido.ids[nombre], "nombre": PREFIJO + nombre, "estado": "hecha"}
        for nombre in ("A3", "B1")
    ]
    # Las hechas siguen igual; B2 y C1, que estaban en curso, vuelven a pendiente.
    assert leer(recorrido) == {
        **FASE_A_HECHA,
        "A2": ("en_curso", -25, None),
        "B1": ("hecha", -10, -6),
    }


@pytest.mark.parametrize(
    ("nombre", "estado", "mensaje"),
    [
        ("A3", "pendiente", "La tarea ya está pendiente."),
        ("A2", "pendiente", "No se puede pasar de «en curso» a «pendiente»."),
        ("A1", "hecha", "La tarea ya está hecha."),
        ("A1", "omitida", "No se puede pasar de «hecha» a «omitida»."),
        ("D1", "omitida", "La tarea ya está omitida."),
        ("D1", "hecha", "No se puede pasar de «omitida» a «hecha»."),
    ],
)
def test_cambios_no_permitidos(recorrido, nombre, estado, mensaje):
    antes = {**A2_EN_CURSO, "D1": ("omitida", None, None)}
    poner(recorrido, antes)
    comprobar_error(recorrido, cambiar(recorrido, nombre, estado), 409, mensaje, antes)


SIN_FECHA = "Este cambio no lleva fecha."


@pytest.mark.parametrize(
    ("nombre", "estado", "dias", "mensaje"),
    [
        ("A2", "hecha", 1, "La fecha no puede ser futura."),
        ("A2", "hecha", -21, "La fecha no puede ser anterior al"),
        ("A2", "omitida", 1, "La fecha no puede ser futura."),
        ("A2", "omitida", -21, "La fecha no puede ser anterior al"),
        ("A3", "omitida", -1, SIN_FECHA),
        ("A1", "pendiente", -1, SIN_FECHA),
    ],
)
def test_fechas_no_validas(recorrido, nombre, estado, dias, mensaje):
    poner(recorrido, A2_EN_CURSO)
    if dias == -21:
        mensaje += f" {dia(-20):%d/%m/%Y}, cuando empezó el paso."
    respuesta = cambiar(recorrido, nombre, estado, dias)
    comprobar_error(recorrido, respuesta, 422, mensaje, A2_EN_CURSO)


def test_rehacer_un_paso_anterior_respeta_el_dia_de_la_omision(recorrido):
    poner(recorrido, A2_EN_CURSO)
    assert cambiar(recorrido, "A2", "omitida", -5).status_code == 200
    assert cambiar(recorrido, "A1", "pendiente").status_code == 200
    assert cambiar(recorrido, "A1", "hecha", -22).status_code == 200
    assert leer(recorrido)["A3"] == ("en_curso", -5, None)


def test_lo_siguiente_no_empieza_antes_del_dia_en_que_se_omitio_una_paralela(recorrido):
    poner(recorrido, {**FALTA_B3, "C1": ("en_curso", -10, None)})
    assert cambiar(recorrido, "B3", "omitida", -2).status_code == 200
    assert cambiar(recorrido, "C1", "hecha", -6).status_code == 200
    assert leer(recorrido)["D1"] == ("en_curso", -2, None)


def test_deshacer_una_omision_despues_de_rehacer_mas_tarde_el_anterior(recorrido):
    poner(recorrido, A2_EN_CURSO)
    assert cambiar(recorrido, "A2", "omitida", -15).status_code == 200
    assert cambiar(recorrido, "A1", "pendiente").status_code == 200
    assert cambiar(recorrido, "A1", "hecha", -8).status_code == 200
    assert cambiar(recorrido, "A2", "pendiente").status_code == 200
    # A2 no pudo empezar antes de que acabara A1.
    assert leer(recorrido) == {
        "A1": ("hecha", -30, -8),
        "A2": ("en_curso", -8, None),
    }


def test_deshacer_en_una_fase_quitada_del_perfil_conserva_su_inicio(recorrido):
    poner(recorrido, {**A2_EN_CURSO, "A1": ("omitida", -30, -20)})
    with conectar() as db:
        db.execute(
            "DELETE FROM perfil_fase WHERE fase_id = %s", (recorrido.fases["A"],)
        )
    assert cambiar(recorrido, "A1", "pendiente").status_code == 200
    assert leer(recorrido)["A1"] == ("en_curso", -30, None)


def test_deshacer_una_omitida_recupera_su_inicio(recorrido):
    assert cambiar(recorrido, "A1", "omitida", -3).status_code == 200
    antes = leer(recorrido)
    assert antes["A2"] == ("en_curso", -3, None)
    assert cambiar(recorrido, "A2", "omitida").status_code == 200
    assert cambiar(recorrido, "A2", "pendiente").status_code == 200
    assert leer(recorrido) == antes


def test_fecha_anterior_al_recorrido(recorrido):
    mensaje = (
        f"La fecha no puede ser anterior al {dia(-30):%d/%m/%Y}, cuando empezó el paso."
    )
    respuesta = cambiar(recorrido, "A2", "hecha", -31)
    comprobar_error(recorrido, respuesta, 422, mensaje, AL_EMPEZAR)


TODO_HECHO = {**FALTA_D1, "D1": ("hecha", -2, -1)}
CORRECCIONES = {
    "la siguiente empieza en la fecha nueva": (
        *(A2_EN_CURSO, "A1", -12),
        {"A1": ("hecha", -30, -12), "A2": ("en_curso", -12, None)},
    ),
    "también si la siguiente ya está hecha": (
        *(A3_EN_CURSO, "A1", -15),
        {"A1": ("hecha", -30, -15), "A2": ("hecha", -15, -9)},
    ),
    "también si la siguiente se omitió": (
        *({**A3_EN_CURSO, "A2": ("omitida", -20, -9)}, "A1", -15),
        {"A1": ("hecha", -30, -15), "A2": ("omitida", -15, -9)},
    ),
    "mueve las dos fases paralelas": (
        *(B2_Y_C, "A3", -8),
        {
            "A3": ("hecha", -20, -8),
            "B1": ("hecha", -8, -6),
            "C1": ("en_curso", -8, None),
        },
    ),
    "la fase siguiente cuenta desde la última paralela": (
        *(TODO_HECHO, "C1", -9),
        {"C1": ("hecha", -10, -9), "D1": ("hecha", -5, -1)},
    ),
    "no mueve la que se adelantó": (
        *(
            {**A2_ADELANTADA, "A1": ("hecha", -30, -10), "A3": ("en_curso", -5, None)},
            "A1",
            -3,
        ),
        {"A1": ("hecha", -30, -3), "A3": ("en_curso", -3, None)},
    ),
}


@pytest.mark.parametrize(
    ("antes", "nombre", "dias", "despues"), CORRECCIONES.values(), ids=CORRECCIONES
)
def test_corregir_la_fecha_de_una_hecha(recorrido, antes, nombre, dias, despues):
    poner(recorrido, antes)
    respuesta = cambiar(recorrido, nombre, "hecha", dias)
    assert respuesta.status_code == 200
    assert respuesta.json()["fecha_fin"] == dia(dias).isoformat()
    assert respuesta.json()["posteriores_afectadas"] == []
    assert leer(recorrido) == {**antes, **despues}


def test_corregir_la_fecha_conserva_cuando_se_registro(recorrido):
    registro = cambiar(recorrido, "A1", "hecha").json()["fecha_registro"]
    respuesta = cambiar(recorrido, "A1", "hecha", -3)
    assert respuesta.json()["fecha_registro"] == registro


@pytest.mark.parametrize(
    ("dias", "mensaje"),
    [
        (1, "La fecha no puede ser futura."),
        (-31, "La fecha no puede ser anterior al {:%d/%m/%Y}, cuando empezó el paso."),
        (
            -8,
            "La fecha no puede ser posterior al {:%d/%m/%Y}, cuando terminó «[test] A2».",
        ),
    ],
)
def test_corregir_con_una_fecha_no_valida(recorrido, dias, mensaje):
    poner(recorrido, A3_EN_CURSO)
    limite = dia(-30 if dias == -31 else -9)
    respuesta = cambiar(recorrido, "A1", "hecha", dias)
    comprobar_error(recorrido, respuesta, 422, mensaje.format(limite), A3_EN_CURSO)


def test_corregir_en_una_fase_quitada_del_perfil(recorrido):
    poner(recorrido, B2_Y_C)
    with conectar() as db:
        db.execute(
            "DELETE FROM perfil_fase WHERE fase_id = %s", (recorrido.fases["A"],)
        )
    assert cambiar(recorrido, "A3", "hecha", -12).status_code == 200
    # Como en cualquier otra: lo que empezó cuando acabó se mueve con ella.
    assert leer(recorrido) == {
        **B2_Y_C,
        "A3": ("hecha", -20, -12),
        "B1": ("hecha", -12, -6),
        "C1": ("en_curso", -12, None),
    }


@pytest.mark.parametrize("estado", ["en_curso", "inventado"])
def test_estado_no_valido(recorrido, estado):
    # «en_curso» tampoco se puede pedir: lo pone la aplicación.
    assert cambiar(recorrido, "A2", estado).status_code == 422
    assert leer(recorrido) == AL_EMPEZAR


def test_tarea_inexistente(cliente):
    respuesta = cliente.patch("/api/tareas/0", json={"estado": "hecha"})
    assert respuesta.status_code == 404
    assert respuesta.json()["detail"] == "No se encontró la tarea."


@pytest.mark.parametrize(
    ("nombre", "estado", "dias"),
    [
        ("A2", "hecha", None),
        ("A2", "omitida", None),
        ("A1", "pendiente", None),
        ("A1", "hecha", -12),
    ],
)
def test_recorrido_cerrado(recorrido, nombre, estado, dias):
    poner(recorrido, A2_EN_CURSO)
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (recorrido.asignacion_id,),
        )
    mensaje = "El recorrido está cerrado y no se puede modificar."
    respuesta = cambiar(recorrido, nombre, estado, dias)
    comprobar_error(recorrido, respuesta, 409, mensaje, A2_EN_CURSO)


def test_dos_cambios_a_la_vez_van_uno_detras_de_otro(recorrido):
    with ThreadPoolExecutor() as hilos, conectar() as db:
        # Con la asignación reservada, las dos peticiones se quedan esperando.
        db.execute(
            "SELECT id FROM asignacion WHERE id = %s FOR UPDATE",
            (recorrido.asignacion_id,),
        )
        peticiones = [
            hilos.submit(cambiar, recorrido, nombre, "hecha") for nombre in ("A1", "A2")
        ]
        limite = time.monotonic() + 10
        esperando = 0
        while esperando < 2 and time.monotonic() < limite:
            time.sleep(0.05)
            esperando = db.execute(
                "SELECT count(DISTINCT pid) FROM pg_locks WHERE NOT granted"
            ).fetchone()[0]
        db.commit()  # Se libera la asignación y las dos siguen.
        assert esperando == 2
        assert [p.result(timeout=10).status_code for p in peticiones] == [200, 200]
    estados = {nombre: estado for nombre, (estado, *_) in leer(recorrido).items()}
    assert estados == {"A1": "hecha", "A2": "hecha", "A3": "en_curso"}
