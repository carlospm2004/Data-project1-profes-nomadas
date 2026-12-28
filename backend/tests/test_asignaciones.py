"""Tests de quitar el perfil de una clienta (#75)."""

from concurrent.futures import ThreadPoolExecutor

import pytest

from tests.conftest import conectar
from tests.test_estados import cierre, clienta, deshacer, pasar_a  # noqa: F401
from tests.test_tareas import (
    A2_EN_CURSO,
    AL_EMPEZAR,
    asignar,
    cambiar,
    dia,
    leer,
    poner,
)
from tests.test_tareas import recorrido  # noqa: F401 (es una fixture)

SIN_PERFIL = "La clienta no tiene un perfil asignado."
CAMPOS = ("asignacion_id", "pasos_hechos", "pasos_omitidos", "documentos")
HA_CAMBIADO = "Su recorrido ha cambiado. Cierra la ventana y vuelve a intentarlo."


def ver(clienta):  # noqa: F811
    return clienta.api.get(f"/api/clientas/{clienta.cliente_id}/perfil")


def quitar(clienta, visto=None):  # noqa: F811
    """Lo quita como lo haría la pantalla: con lo que se acaba de consultar."""
    visto = visto or ver(clienta).json()
    cuerpo = {c: visto[c] for c in CAMPOS}
    return clienta.api.post(
        f"/api/clientas/{clienta.cliente_id}/perfil/quitar", json=cuerpo
    )


def documento(clienta, tarea, estado="pendiente"):  # noqa: F811
    with conectar() as db:
        db.execute(
            "INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket,"
            " nombre_original, tipo_mime, tamano_bytes, estado, revisado_por, revisado_en)"
            " SELECT %(clienta)s, %(tarea)s, 'prueba/cv.pdf', 'cv.pdf', 'application/pdf',"
            " 10, %(estado)s, CASE WHEN %(estado)s <> 'pendiente' THEN min(id) END,"
            " CASE WHEN %(estado)s <> 'pendiente' THEN now() END"
            " FROM usuario WHERE rol = 'admin'",
            {
                "clienta": clienta.cliente_id,
                "tarea": clienta.ids[tarea],
                "estado": estado,
            },
        )


def es_de_subir(clienta, tarea):  # noqa: F811
    with conectar() as db:
        db.execute(
            "UPDATE paso SET tipo = 'subir' WHERE id ="
            " (SELECT paso_id FROM tarea_cliente WHERE id = %s)",
            (clienta.ids[tarea],),
        )


def contar(tabla, clienta):  # noqa: F811
    filtro = {
        "asignacion": "id = %s",
        "tarea_cliente": "asignacion_id = %s",
        "documento": "tarea_cliente_id IN"
        " (SELECT id FROM tarea_cliente WHERE asignacion_id = %s)",
    }[tabla]
    with conectar() as db:
        return db.execute(
            f"SELECT count(*) FROM {tabla} WHERE {filtro}", (clienta.asignacion_id,)
        ).fetchone()[0]


def test_dice_lo_que_ha_hecho_con_su_perfil(clienta):  # noqa: F811
    es_de_subir(clienta, "A1")
    es_de_subir(clienta, "A2")
    documento(clienta, "A1", "rechazado")
    documento(clienta, "A1")  # el paso ya está hecho: no está en la cola de revisión
    documento(clienta, "A2")
    datos = ver(clienta).json()
    assert datos.pop("perfil")
    assert datos == {
        "asignacion_id": clienta.asignacion_id,
        "pasos_hechos": 1,
        "pasos_omitidos": 0,
        "documentos": 3,
        "documentos_pendientes": 1,
    }


@pytest.mark.parametrize("estado", ["activa", "pausada"])
def test_sin_pasos_hechos_el_recorrido_se_borra(clienta, estado):  # noqa: F811
    poner(clienta, AL_EMPEZAR)
    if estado == "pausada":
        assert pasar_a(clienta, "pausada").status_code == 200
    respuesta = quitar(clienta)
    assert respuesta.status_code == 200
    assert respuesta.json()["perfil"] is None
    assert respuesta.json()["estado"] == estado
    assert contar("asignacion", clienta) == contar("tarea_cliente", clienta) == 0


def test_con_pasos_hechos_se_cierra_y_se_conserva(clienta):  # noqa: F811
    antes = leer(clienta)
    respuesta = quitar(clienta)
    assert respuesta.status_code == 200
    assert respuesta.json()["perfil"] is None
    assert cierre(clienta) == 0
    assert leer(clienta) == antes


@pytest.mark.parametrize("estado", ["pendiente", "aceptado", "rechazado"])
def test_con_un_documento_tambien_se_conserva(clienta, estado):  # noqa: F811
    poner(clienta, AL_EMPEZAR)
    documento(clienta, "A1", estado)
    assert quitar(clienta).status_code == 200
    assert cierre(clienta) == 0
    assert contar("documento", clienta) == 1


def test_con_un_paso_omitido_tambien_se_conserva(clienta):  # noqa: F811
    poner(clienta, AL_EMPEZAR)
    assert cambiar(clienta, "A1", "omitida").status_code == 200
    antes, visto = leer(clienta), ver(clienta).json()
    assert (visto["pasos_hechos"], visto["pasos_omitidos"]) == (0, 1)
    assert quitar(clienta).status_code == 200
    assert cierre(clienta) == 0
    assert [a["pasos_omitidos"] for a in anteriores(clienta)] == [1]
    assert seguir(clienta).status_code == 201
    assert leer(clienta) == antes


@pytest.mark.parametrize("con_pasos", [True, False])
def test_despues_se_corrige_el_programa_y_se_asigna_otro(clienta, con_pasos):  # noqa: F811
    poner(clienta, A2_EN_CURSO if con_pasos else AL_EMPEZAR)
    ruta = f"/api/clientas/{clienta.cliente_id}"
    programa = clienta.api.get(ruta).json()["programa_id"]
    with conectar() as db:
        otro = db.execute(
            "SELECT id FROM programa WHERE id <> %s ORDER BY id LIMIT 1", (programa,)
        ).fetchone()[0]
    assert clienta.api.patch(ruta, json={"programa_id": otro}).status_code == 409

    assert quitar(clienta).status_code == 200
    respuesta = clienta.api.patch(ruta, json={"programa_id": otro})
    assert respuesta.status_code == 200
    assert respuesta.json()["programa_id"] == otro
    # Y con el programa del perfil se le puede volver a asignar, desde cero.
    assert clienta.api.patch(ruta, json={"programa_id": programa}).status_code == 200
    asignar(clienta)
    assert ver(clienta).json()["pasos_hechos"] == 0
    assert leer(clienta) == {"A1": ("en_curso", 0, None)}


def anteriores(clienta):  # noqa: F811
    """Lo que se ofrece al volver a asignarle el mismo perfil."""
    perfiles = clienta.api.get(f"/api/clientas/{clienta.cliente_id}/perfiles").json()
    return next(p["anteriores"] for p in perfiles if p["id"] == clienta.perfil_id)


def seguir(clienta, **cambios):  # noqa: F811
    cuerpo = {
        "perfil_id": clienta.perfil_id,
        "seguir_asignacion_id": clienta.asignacion_id,
    }
    return clienta.api.post(
        f"/api/clientas/{clienta.cliente_id}/asignaciones", json=cuerpo | cambios
    )


def test_puede_seguir_donde_lo_dejo(clienta):  # noqa: F811
    es_de_subir(clienta, "A2")
    documento(clienta, "A2")
    assert anteriores(clienta) == []  # todavía lo tiene
    visto, tareas = ver(clienta).json(), leer(clienta)
    assert quitar(clienta).status_code == 200
    assert anteriores(clienta) == [
        {
            "asignacion_id": clienta.asignacion_id,
            "fecha_fin": dia(0).isoformat(),
            "pasos_hechos": 1,
            "pasos_omitidos": 0,
            "documentos": 1,
        }
    ]

    respuesta = seguir(clienta)
    assert respuesta.status_code == 201
    assert respuesta.json() == {
        "asignacion_id": clienta.asignacion_id,
        "tareas_generadas": 0,
    }
    assert ver(clienta).json() == visto and leer(clienta) == tareas
    # El documento vuelve a la cola de revisión.
    cola = clienta.api.get("/api/documentos", params={"estado": "pendiente"}).json()
    assert clienta.cliente_id in [d["cliente_id"] for d in cola]


def test_si_empieza_de_cero_conserva_el_anterior(clienta):  # noqa: F811
    primero, tareas = clienta.asignacion_id, leer(clienta)
    assert quitar(clienta).status_code == 200
    asignar(clienta)
    assert clienta.asignacion_id != primero
    assert leer(clienta) == {"A1": ("en_curso", 0, None)}
    clienta.asignacion_id = primero
    assert cierre(clienta) == 0 and leer(clienta) == tareas


def test_puede_seguir_en_cualquiera_de_los_guardados(clienta):  # noqa: F811
    primero, tareas = clienta.asignacion_id, leer(clienta)
    assert quitar(clienta).status_code == 200
    asignar(clienta)
    segundo = clienta.asignacion_id
    documento(clienta, "A1")
    assert quitar(clienta).status_code == 200
    # Cerrados el mismo día: primero el más nuevo.
    guardados = [
        (a["asignacion_id"], a["pasos_hechos"], a["documentos"])
        for a in anteriores(clienta)
    ]
    assert guardados == [(segundo, 0, 1), (primero, 1, 0)]

    assert seguir(clienta, seguir_asignacion_id=primero).status_code == 201
    clienta.asignacion_id = primero
    assert leer(clienta) == tareas
    # El otro sigue guardado.
    assert [a["asignacion_id"] for a in anteriores(clienta)] == [segundo]


def test_un_recorrido_borrado_no_se_ofrece(clienta):  # noqa: F811
    poner(clienta, AL_EMPEZAR)
    assert quitar(clienta).status_code == 200
    assert anteriores(clienta) == []
    assert seguir(clienta).status_code == 409


def test_al_seguir_se_adapta_a_las_fases_de_ahora(clienta):  # noqa: F811
    """Si mientras tanto se quitó la fase en la que estaba, pasa a la siguiente."""
    assert quitar(clienta).status_code == 200
    with conectar() as db:
        db.execute(
            "DELETE FROM perfil_fase WHERE perfil_id = %s AND fase_id = %s",
            (clienta.perfil_id, clienta.fases["A"]),
        )
    assert seguir(clienta).status_code == 201
    en_curso = [n for n, t in leer(clienta).items() if t[0] == "en_curso"]
    assert "B1" in en_curso


def test_no_se_sigue_en_un_recorrido_que_no_toca(clienta):  # noqa: F811
    # Lo tiene abierto.
    assert seguir(clienta).status_code == 409
    assert quitar(clienta).status_code == 200
    # No existe, o es de otra clienta.
    with conectar() as db:
        ajeno = db.execute(
            "SELECT id FROM asignacion WHERE cliente_id <> %s AND fecha_fin IS NOT NULL"
            " LIMIT 1",
            (clienta.cliente_id,),
        ).fetchone()[0]
    for otro in (999999, ajeno):
        assert seguir(clienta, seguir_asignacion_id=otro).status_code == 409
    assert seguir(clienta, seguir_asignacion_id=0).status_code == 422
    # Ya se le ha asignado otra vez, desde cero.
    primero = clienta.asignacion_id
    asignar(clienta)
    respuesta = seguir(clienta, seguir_asignacion_id=primero)
    assert respuesta.status_code == 409
    assert respuesta.json()["detail"] == "La clienta ya tiene un perfil activo."


def test_sin_perfil_no_hay_nada_que_quitar(clienta):  # noqa: F811
    visto = ver(clienta).json()
    assert quitar(clienta, visto).status_code == 200
    assert ver(clienta).status_code == 404
    # Un doble clic: el segundo ya no encuentra nada.
    respuesta = quitar(clienta, visto)
    assert (respuesta.status_code, respuesta.json()["detail"]) == (409, SIN_PERFIL)


@pytest.mark.parametrize(
    "cambio",
    [
        lambda c: cambiar(c, "A2", "hecha"),
        lambda c: cambiar(c, "A2", "omitida"),
        lambda c: documento(c, "A2"),
    ],
    ids=["paso", "omitido", "documento"],
)
def test_si_ha_avanzado_mientras_tanto_no_se_quita(clienta, cambio):  # noqa: F811
    visto = ver(clienta).json()
    cambio(clienta)
    respuesta = quitar(clienta, visto)
    assert (respuesta.status_code, respuesta.json()["detail"]) == (409, HA_CAMBIADO)
    assert cierre(clienta) is None


def test_no_quita_otro_perfil_asignado_despues(clienta):  # noqa: F811
    poner(clienta, AL_EMPEZAR)
    visto = ver(clienta).json()
    assert quitar(clienta, visto).status_code == 200
    asignar(clienta)
    respuesta = quitar(clienta, visto)
    assert (respuesta.status_code, respuesta.json()["detail"]) == (409, HA_CAMBIADO)
    assert cierre(clienta) is None


def test_una_colocada_conserva_su_recorrido(clienta):  # noqa: F811
    visto = ver(clienta).json()
    assert pasar_a(clienta, "colocada").status_code == 200
    respuesta = quitar(clienta, visto)
    assert (respuesta.status_code, respuesta.json()["detail"]) == (409, SIN_PERFIL)
    # Y al deshacerlo sigue teniendo su perfil.
    assert deshacer(clienta, "colocada").status_code == 200
    assert ver(clienta).json() == visto


@pytest.mark.parametrize("volver", ["deshacer", "activa"])
def test_no_vuelve_un_perfil_quitado_de_otro_programa(clienta, volver):  # noqa: F811
    """Todo el mismo día: se le quita, cambia de programa, se coloca y vuelve."""
    assert quitar(clienta).status_code == 200
    ruta = f"/api/clientas/{clienta.cliente_id}"
    programa = clienta.api.get(ruta).json()["programa_id"]
    with conectar() as db:
        otro = db.execute(
            "SELECT id FROM programa WHERE id <> %s ORDER BY id LIMIT 1", (programa,)
        ).fetchone()[0]
    assert clienta.api.patch(ruta, json={"programa_id": otro}).status_code == 200
    assert pasar_a(clienta, "colocada").status_code == 200
    respuesta = (
        deshacer(clienta, "colocada")
        if volver == "deshacer"
        else pasar_a(clienta, "activa")
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["perfil"] is None
    assert cierre(clienta) == 0


def test_a_una_de_baja_no_se_le_quita(clienta):  # noqa: F811
    visto = ver(clienta).json()
    ruta = f"/api/clientas/{clienta.cliente_id}"
    assert clienta.api.post(f"{ruta}/baja").status_code == 200
    respuesta = quitar(clienta, visto)
    assert respuesta.status_code == 409
    assert "de baja" in respuesta.json()["detail"]


def test_quitar_a_una_clienta_que_no_existe(cliente):
    ruta = "/api/clientas/999999/perfil"
    assert cliente.get(ruta).status_code == 404
    cuerpo = dict.fromkeys(CAMPOS, 0) | {"asignacion_id": 1}
    assert cliente.post(f"{ruta}/quitar", json=cuerpo).status_code == 404


@pytest.mark.parametrize(
    "cambio",
    [
        {"asignacion_id": 0},
        {"pasos_hechos": -1},
        {"pasos_omitidos": -1},
        {"documentos": None},
    ],
)
def test_datos_no_validos(clienta, cambio):  # noqa: F811
    assert quitar(clienta, ver(clienta).json() | cambio).status_code == 422
    assert cierre(clienta) is None


def test_quitar_y_completar_un_paso_a_la_vez(clienta):  # noqa: F811
    """Gane quien gane, no se pierde un paso hecho."""
    poner(clienta, AL_EMPEZAR)
    visto = ver(clienta).json()
    with ThreadPoolExecutor(2) as hilos:
        quitado = hilos.submit(quitar, clienta, visto)
        hecho = hilos.submit(cambiar, clienta, "A1", "hecha")
    codigos = (quitado.result().status_code, hecho.result().status_code)
    assert codigos in {(200, 404), (409, 200)}
    assert contar("asignacion", clienta) == (0 if codigos[0] == 200 else 1)
