"""Tests de los estados de una clienta y de su historial (cambio_estado)."""

from concurrent.futures import ThreadPoolExecutor

import psycopg
import pytest

from tests.conftest import conectar
from tests.test_tareas import A2_EN_CURSO, cambiar, dia, leer, poner
from tests.test_tareas import recorrido  # noqa: F401 (es una fixture)


def test_los_datos_de_prueba_tienen_su_historial():
    """El primer cambio es el alta; el último coincide con cliente.estado."""
    with conectar() as db:
        filas = db.execute(
            """
            SELECT c.id, c.estado, c.fecha_alta,
                   array_agg(ce.estado ORDER BY ce.fecha, ce.id) AS estados,
                   min(ce.fecha) AS primera
            FROM cliente c LEFT JOIN cambio_estado ce ON ce.cliente_id = c.id
            GROUP BY c.id
            """
        ).fetchall()
    assert filas
    for _, estado, fecha_alta, estados, primera in filas:
        assert estados[0] == "activa" and estados[-1] == estado
        assert primera == fecha_alta


def test_las_colocadas_y_las_bajas_tienen_el_recorrido_cerrado():
    with conectar() as db:
        abiertas = db.execute(
            "SELECT c.id FROM cliente c JOIN asignacion a ON a.cliente_id = c.id"
            " WHERE c.estado IN ('colocada', 'baja') AND a.fecha_fin IS NULL"
        ).fetchall()
    assert abiertas == []


def test_la_base_de_datos_rechaza_otros_estados():
    with conectar() as db:
        with pytest.raises(psycopg.errors.CheckViolation) as error:
            db.execute(
                "INSERT INTO cambio_estado (cliente_id, estado, fecha)"
                " SELECT min(id), 'dormida', current_date FROM cliente"
            )
        assert error.value.diag.constraint_name == "cambio_estado_estado_valido"


def historial(cliente_id):
    """Sus cambios de estado, con la fecha en días respecto a hoy."""
    with conectar() as db:
        return db.execute(
            "SELECT estado, fecha - current_date FROM cambio_estado"
            " WHERE cliente_id = %s ORDER BY fecha, id",
            (cliente_id,),
        ).fetchall()


def cierre(clienta):
    """Cuándo se cerró su recorrido, en días respecto a hoy. None si está abierto."""
    with conectar() as db:
        return db.execute(
            "SELECT fecha_fin - current_date FROM asignacion WHERE id = %s",
            (clienta.asignacion_id,),
        ).fetchone()[0]


@pytest.fixture
def clienta(recorrido):  # noqa: F811
    """Alta hace 40 días y perfil desde hace 30, con A2 en curso."""
    with conectar() as db:
        db.execute(
            "UPDATE cliente SET fecha_alta = current_date - 40 WHERE id = %s",
            (recorrido.cliente_id,),
        )
        db.execute(
            "INSERT INTO cambio_estado (cliente_id, estado, fecha)"
            " VALUES (%s, 'activa', current_date - 40)",
            (recorrido.cliente_id,),
        )
    poner(recorrido, A2_EN_CURSO)
    return recorrido


def pasar_a(clienta, estado, dias=None):
    cuerpo = {"estado": estado}
    if dias is not None:
        cuerpo["fecha"] = dia(dias).isoformat()
    return clienta.api.patch(f"/api/clientas/{clienta.cliente_id}/estado", json=cuerpo)


def pasar_por(clienta, cambios):
    for estado, dias in cambios:
        assert pasar_a(clienta, estado, dias).status_code == 200


def test_pausar_y_volver(clienta):
    respuesta = pasar_a(clienta, "pausada", -10)
    assert respuesta.status_code == 200
    ficha = respuesta.json()
    assert ficha["estado"] == "pausada"
    assert ficha["estado_desde"] == dia(-10).isoformat()
    assert cierre(clienta) is None
    # Sin fecha, es hoy.
    assert pasar_a(clienta, "activa").json()["estado"] == "activa"
    assert historial(clienta.cliente_id) == [
        ("activa", -40),
        ("pausada", -10),
        ("activa", 0),
    ]


def test_el_ultimo_cambio_coincide_siempre_con_el_estado(clienta):
    """También con varios cambios el mismo día: vale el último que se apuntó."""
    for estado in ("pausada", "activa", "colocada", "activa", "pausada"):
        pasar_por(clienta, [(estado, 0)])
        with conectar() as db:
            actual = db.execute(
                "SELECT estado FROM cliente WHERE id = %s", (clienta.cliente_id,)
            ).fetchone()[0]
        assert historial(clienta.cliente_id)[-1] == (estado, 0)
        assert actual == estado


def test_en_pausa_se_pueden_marcar_pasos(clienta):
    pasar_por(clienta, [("pausada", -3)])
    assert cambiar(clienta, "A2", "hecha").status_code == 200


@pytest.mark.parametrize("antes", [[], [("pausada", -20)]])
def test_al_colocarla_se_cierra_su_recorrido(clienta, antes):
    pasar_por(clienta, antes)
    tareas = leer(clienta)
    ficha = pasar_a(clienta, "colocada", -5).json()
    assert ficha["estado"] == "colocada" and ficha["perfil"] is None
    assert cierre(clienta) == -5
    assert leer(clienta) == tareas
    assert cambiar(clienta, "A2", "hecha").status_code == 409


def test_una_colocada_que_vuelve_sigue_donde_lo_dejo(clienta):
    tareas = leer(clienta)
    pasar_por(clienta, [("colocada", -5)])
    ficha = pasar_a(clienta, "activa", -1).json()
    assert ficha["estado"] == "activa" and ficha["perfil"]
    assert cierre(clienta) is None and leer(clienta) == tareas
    assert cambiar(clienta, "A2", "hecha").status_code == 200


def test_colocar_y_volver_sin_perfil(clienta):
    with conectar() as db:
        db.execute("DELETE FROM asignacion WHERE id = %s", (clienta.asignacion_id,))
    pasar_por(clienta, [("colocada", -5), ("activa", -1)])


@pytest.mark.parametrize(
    "antes, estado, mensaje",
    [
        ([], "activa", "La clienta ya está activa."),
        ([("pausada", -5)], "pausada", "La clienta ya está pausada."),
        (
            [("colocada", -5)],
            "pausada",
            "No se puede pasar de «colocada» a «pausada».",
        ),
    ],
)
def test_cambios_de_estado_no_permitidos(clienta, antes, estado, mensaje):
    pasar_por(clienta, antes)
    previo = historial(clienta.cliente_id)
    respuesta = pasar_a(clienta, estado)
    assert respuesta.status_code == 409
    assert respuesta.json()["detail"] == mensaje
    assert historial(clienta.cliente_id) == previo


@pytest.mark.parametrize(
    "antes, estado, dias, mensaje",
    [
        ([], "pausada", 1, "La fecha no puede ser futura."),
        ([], "pausada", -41, "cuando pasó a «activa»."),
        ([], "colocada", -31, "cuando empezó su recorrido."),
        ([("pausada", -10)], "activa", -11, "cuando pasó a «pausada»."),
        # Al corregir, se compara con el cambio anterior.
        ([("pausada", -10)], "pausada", -41, "cuando pasó a «activa»."),
        ([("pausada", -10)], "pausada", 1, "La fecha no puede ser futura."),
        ([("colocada", -10)], "colocada", -31, "cuando empezó su recorrido."),
    ],
)
def test_fechas_de_estado_no_validas(clienta, antes, estado, dias, mensaje):
    pasar_por(clienta, antes)
    previo, cerrado = historial(clienta.cliente_id), cierre(clienta)
    respuesta = pasar_a(clienta, estado, dias)
    assert respuesta.status_code == 422
    assert respuesta.json()["detail"].endswith(mensaje)
    assert historial(clienta.cliente_id) == previo
    assert cierre(clienta) == cerrado


def test_corregir_la_fecha_no_anade_otro_cambio(clienta):
    pasar_por(clienta, [("pausada", 0)])
    assert pasar_a(clienta, "pausada", -3).json()["estado_desde"] == dia(-3).isoformat()
    assert historial(clienta.cliente_id) == [("activa", -40), ("pausada", -3)]


def test_corregir_la_fecha_de_colocada_mueve_el_cierre(clienta):
    pasar_por(clienta, [("colocada", -5), ("colocada", -8)])
    assert cierre(clienta) == -8
    pasar_por(clienta, [("activa", 0)])
    assert cierre(clienta) is None


def test_la_fecha_del_primer_estado_se_corrige_en_la_ficha(clienta):
    respuesta = pasar_a(clienta, "activa", -39)
    assert respuesta.status_code == 409
    assert "corrige la fecha de alta" in respuesta.json()["detail"]


def deshacer(clienta, estado):
    return clienta.api.post(
        f"/api/clientas/{clienta.cliente_id}/estado/deshacer", json={"estado": estado}
    )


@pytest.mark.parametrize(
    "antes, cambio",
    [
        ([], ("pausada", -5)),
        ([], ("colocada", -5)),
        ([("pausada", -10)], ("activa", -5)),
        ([("pausada", -10)], ("colocada", -5)),
        # Vuelve a colocada, con el recorrido cerrado el día que se colocó.
        ([("colocada", -10)], ("activa", -5)),
        # Con dos cambios el mismo día se quita el que se apuntó después.
        ([("pausada", 0)], ("activa", 0)),
    ],
)
def test_deshacer_lo_deja_todo_como_estaba(clienta, antes, cambio):
    pasar_por(clienta, antes)
    ruta = f"/api/clientas/{clienta.cliente_id}"

    def situacion():
        ficha = clienta.api.get(ruta).json()
        return ficha, historial(clienta.cliente_id), cierre(clienta), leer(clienta)

    previa = situacion()
    pasar_por(clienta, [cambio])
    assert situacion() != previa
    respuesta = deshacer(clienta, cambio[0])
    assert respuesta.status_code == 200
    assert situacion() == previa
    assert respuesta.json() == previa[0]


def test_deshacer_varios_cambios_hasta_el_alta(clienta):
    pasar_por(clienta, [("colocada", -5), ("activa", -3), ("pausada", -1)])
    for estado in ("pausada", "activa", "colocada"):
        assert deshacer(clienta, estado).status_code == 200
    assert historial(clienta.cliente_id) == [("activa", -40)]
    assert cierre(clienta) is None
    respuesta = deshacer(clienta, "activa")
    assert respuesta.status_code == 409
    assert "ningún cambio" in respuesta.json()["detail"]


def test_deshacer_conserva_los_pasos_marcados_despues(clienta):
    pasar_por(clienta, [("colocada", -5), ("activa", -3)])
    assert cambiar(clienta, "A2", "hecha").status_code == 200
    tareas = leer(clienta)
    assert deshacer(clienta, "activa").status_code == 200
    assert cierre(clienta) == -5 and leer(clienta) == tareas


def test_dos_clics_en_deshacer_quitan_un_solo_cambio(clienta):
    pasar_por(clienta, [("pausada", -5), ("activa", -3)])
    with ThreadPoolExecutor(2) as hilos:
        codigos = list(
            hilos.map(lambda _: deshacer(clienta, "activa").status_code, "ab")
        )
    assert sorted(codigos) == [200, 409]
    assert historial(clienta.cliente_id) == [("activa", -40), ("pausada", -5)]


def test_no_se_deshace_si_despues_se_le_asigno_otro_perfil(clienta):
    pasar_por(clienta, [("colocada", -5), ("activa", -3)])
    with conectar() as db:
        # Como si no tuviera recorrido al colocarla y se lo asignaran al volver.
        db.execute(
            "UPDATE asignacion SET fecha_inicio = current_date - 2 WHERE id = %s",
            (clienta.asignacion_id,),
        )
    previo = historial(clienta.cliente_id)
    respuesta = deshacer(clienta, "activa")
    assert respuesta.status_code == 409
    assert "perfil asignado después" in respuesta.json()["detail"]
    assert historial(clienta.cliente_id) == previo and cierre(clienta) is None


def test_una_baja_no_se_deshace(clienta):
    ruta = f"/api/clientas/{clienta.cliente_id}"
    pasar_por(clienta, [("pausada", -5)])
    assert clienta.api.post(f"{ruta}/baja").status_code == 200
    previo = historial(clienta.cliente_id)
    assert deshacer(clienta, "pausada").status_code == 409
    assert deshacer(clienta, "baja").status_code == 422
    assert historial(clienta.cliente_id) == previo


def test_deshacer_en_una_clienta_que_no_existe(cliente):
    respuesta = cliente.post(
        "/api/clientas/999999/estado/deshacer", json={"estado": "pausada"}
    )
    assert respuesta.status_code == 404


def test_baja_no_es_un_cambio_de_estado_mas(clienta):
    """Borra datos, así que tiene su propia operación."""
    assert pasar_a(clienta, "baja").status_code == 422


def test_dos_cambios_a_la_vez(clienta):
    """Solo entra uno: el segundo ve el estado que dejó el primero."""
    with ThreadPoolExecutor(2) as hilos:
        codigos = list(
            hilos.map(lambda _: pasar_a(clienta, "pausada").status_code, "ab")
        )
    assert sorted(codigos) == [200, 409]
    assert len(historial(clienta.cliente_id)) == 2


@pytest.mark.parametrize("estado", ["colocada", "baja"])
def test_no_se_asigna_un_perfil_a_una_colocada_ni_a_una_baja(cliente, estado):
    with conectar() as db:
        cliente_id, perfil_id = db.execute(
            "SELECT c.id, a.perfil_id FROM cliente c JOIN asignacion a"
            " ON a.cliente_id = c.id WHERE c.estado = %s",
            (estado,),
        ).fetchone()
    respuesta = cliente.post(
        f"/api/clientas/{cliente_id}/asignaciones", json={"perfil_id": perfil_id}
    )
    assert respuesta.status_code == 409
    assert estado in respuesta.json()["detail"]


def test_estado_de_una_clienta_que_no_existe(cliente):
    respuesta = cliente.patch("/api/clientas/999999/estado", json={"estado": "activa"})
    assert respuesta.status_code == 404
