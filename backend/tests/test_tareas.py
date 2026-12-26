import pytest

from tests.conftest import PREFIJO, conectar


@pytest.fixture
def clienta_con_recorrido(cliente):
    """Clienta temporal con el perfil de crèche asignado; se borra al acabar."""
    with conectar() as db:
        perfil_id, programa, origen, destino = db.execute(
            "SELECT id, programa_id, pais_origen_id, pais_destino_id FROM perfil "
            "WHERE nombre = 'Crèche · España → Irlanda'"
        ).fetchone()
        cliente_id = db.execute(
            "INSERT INTO cliente (programa_id, pais_origen_id, pais_destino_id) "
            "VALUES (%s, %s, %s) RETURNING id",
            (programa, origen, destino),
        ).fetchone()[0]

    try:
        respuesta = cliente.post(
            f"/api/clientas/{cliente_id}/asignaciones", json={"perfil_id": perfil_id}
        )
        assert respuesta.status_code == 201
        yield cliente_id
    finally:
        with conectar() as db:
            # Al borrar la asignación se borran también sus tareas.
            db.execute("DELETE FROM asignacion WHERE cliente_id = %s", (cliente_id,))
            db.execute("DELETE FROM cliente WHERE id = %s", (cliente_id,))


def tareas_del_recorrido(cliente, cliente_id):
    recorrido = cliente.get(f"/api/clientas/{cliente_id}/recorrido").json()
    return [tarea for fase in recorrido["fases"] for tarea in fase["tareas"]]


def test_empezar_tarea(cliente, clienta_con_recorrido):
    primera, *resto = tareas_del_recorrido(cliente, clienta_con_recorrido)
    respuesta = cliente.patch(
        f"/api/tareas/{primera['id']}", json={"estado": "en_curso"}
    )
    assert respuesta.status_code == 200
    with conectar() as db:
        hoy = db.execute("SELECT current_date").fetchone()[0].isoformat()
    assert respuesta.json() == {
        "id": primera["id"],
        "estado": "en_curso",
        "fecha_inicio": hoy,
        "fecha_fin": None,
        "fecha_registro": None,
        "posteriores_afectadas": [],
    }

    # El cambio se ve en el recorrido y no afecta a las demás tareas.
    empezada, *demas = tareas_del_recorrido(cliente, clienta_con_recorrido)
    assert empezada["id"] == primera["id"]
    assert empezada["estado"] == "en_curso"
    assert empezada["fecha_inicio"] == hoy
    assert demas == resto


def test_empezar_tarea_inexistente(cliente):
    respuesta = cliente.patch("/api/tareas/0", json={"estado": "en_curso"})
    assert respuesta.status_code == 404
    assert respuesta.json()["detail"] == "No se encontró la tarea."


def test_estado_no_valido(cliente, clienta_con_recorrido):
    tarea = tareas_del_recorrido(cliente, clienta_con_recorrido)[0]
    respuesta = cliente.patch(
        f"/api/tareas/{tarea['id']}", json={"estado": "inventado"}
    )
    assert respuesta.status_code == 422
    assert tareas_del_recorrido(cliente, clienta_con_recorrido)[0] == tarea


def dia(dias):
    """Fecha a tantos días de hoy, según la base de datos."""
    with conectar() as db:
        return db.execute("SELECT current_date + %s::int", (dias,)).fetchone()[0]


def buscar_tarea(cliente, cliente_id, nombre):
    tareas = tareas_del_recorrido(cliente, cliente_id)
    return next(tarea["id"] for tarea in tareas if tarea["nombre"] == nombre)


def preparar_tarea(cliente, cliente_id, estado, nombre="Empieza con nosotras"):
    """Deja una tarea en ese estado: empezó hace 5 días y acabó hace 2."""
    tarea_id = buscar_tarea(cliente, cliente_id, nombre)
    inicio = dia(-5) if estado in ("en_curso", "hecha") else None
    fin = dia(-2) if estado == "hecha" else None
    with conectar() as db:
        db.execute(
            "UPDATE tarea_cliente SET estado = %s, fecha_inicio = %s, fecha_fin = %s,"
            " fecha_registro = %s WHERE id = %s",
            (estado, inicio, fin, fin, tarea_id),
        )
    return tarea_id


def leer_tarea(tarea_id):
    with conectar() as db:
        return db.execute(
            "SELECT estado, fecha_inicio, fecha_fin, fecha_registro"
            " FROM tarea_cliente WHERE id = %s",
            (tarea_id,),
        ).fetchone()


# Inicio y fin son los días respecto a hoy que deben quedar guardados.
@pytest.mark.parametrize(
    ("actual", "nuevo", "dias", "inicio", "fin"),
    [
        ("pendiente", "en_curso", None, 0, None),
        ("pendiente", "en_curso", -1, -1, None),
        ("en_curso", "hecha", None, -5, 0),
        ("en_curso", "hecha", -1, -5, -1),
        ("en_curso", "hecha", -5, -5, -5),  # empezada y acabada el mismo día
        ("pendiente", "omitida", None, None, None),
        ("en_curso", "omitida", None, None, None),
        ("hecha", "en_curso", None, -5, None),
        ("en_curso", "pendiente", None, None, None),
        ("hecha", "pendiente", None, None, None),
        ("omitida", "pendiente", None, None, None),
    ],
)
def test_cambios_permitidos(
    cliente, clienta_con_recorrido, actual, nuevo, dias, inicio, fin
):
    tarea_id = preparar_tarea(cliente, clienta_con_recorrido, actual)
    cuerpo = {"estado": nuevo}
    if dias is not None:
        cuerpo["fecha"] = dia(dias).isoformat()
    respuesta = cliente.patch(f"/api/tareas/{tarea_id}", json=cuerpo)
    assert respuesta.status_code == 200

    fecha_inicio = None if inicio is None else dia(inicio).isoformat()
    fecha_fin = None if fin is None else dia(fin).isoformat()
    datos = respuesta.json()
    en_recorrido = tareas_del_recorrido(cliente, clienta_con_recorrido)[0]
    for tarea in (datos, en_recorrido):
        assert tarea["id"] == tarea_id
        assert tarea["estado"] == nuevo
        assert tarea["fecha_inicio"] == fecha_inicio
        assert tarea["fecha_fin"] == fecha_fin
    # Solo una tarea hecha tiene fecha de registro.
    assert (datos["fecha_registro"] is not None) == (nuevo == "hecha")


@pytest.mark.parametrize(
    ("actual", "nuevo", "mensaje"),
    [
        ("pendiente", "pendiente", "La tarea ya está pendiente."),
        ("pendiente", "hecha", "Primero hay que empezar la tarea."),
        ("en_curso", "en_curso", "La tarea ya está en curso."),
        ("hecha", "hecha", "La tarea ya está hecha."),
        ("hecha", "omitida", "No se puede pasar de «hecha» a «omitida»."),
        ("omitida", "omitida", "La tarea ya está omitida."),
        ("omitida", "en_curso", "No se puede pasar de «omitida» a «en curso»."),
        ("omitida", "hecha", "No se puede pasar de «omitida» a «hecha»."),
    ],
)
def test_cambios_no_permitidos(cliente, clienta_con_recorrido, actual, nuevo, mensaje):
    tarea_id = preparar_tarea(cliente, clienta_con_recorrido, actual)
    antes = leer_tarea(tarea_id)
    respuesta = cliente.patch(f"/api/tareas/{tarea_id}", json={"estado": nuevo})
    assert respuesta.status_code == 409
    assert respuesta.json()["detail"] == mensaje
    assert leer_tarea(tarea_id) == antes


def test_corregir_la_fecha_de_fin(cliente, clienta_con_recorrido):
    tarea_id = preparar_tarea(cliente, clienta_con_recorrido, "en_curso")
    url = f"/api/tareas/{tarea_id}"
    buena = dia(-3).isoformat()
    assert cliente.patch(url, json={"estado": "hecha"}).status_code == 200
    assert cliente.patch(url, json={"estado": "en_curso"}).status_code == 200
    respuesta = cliente.patch(url, json={"estado": "hecha", "fecha": buena})
    assert respuesta.status_code == 200
    assert respuesta.json()["fecha_inicio"] == dia(-5).isoformat()
    assert respuesta.json()["fecha_fin"] == buena


# Días de hoy a la fecha enviada, y el error que debe dar.
@pytest.mark.parametrize(
    ("actual", "nuevo", "dias", "mensaje"),
    [
        ("pendiente", "en_curso", 1, "La fecha no puede ser futura."),
        ("en_curso", "hecha", 1, "La fecha no puede ser futura."),
        ("en_curso", "hecha", -6, "La fecha de fin no puede ser anterior al inicio"),
        ("pendiente", "omitida", -1, "La fecha solo se indica al empezar"),
        ("en_curso", "omitida", -1, "La fecha solo se indica al empezar"),
        ("hecha", "en_curso", -1, "La fecha solo se indica al empezar"),
        ("en_curso", "pendiente", -1, "La fecha solo se indica al empezar"),
        ("hecha", "pendiente", -1, "La fecha solo se indica al empezar"),
        ("omitida", "pendiente", -1, "La fecha solo se indica al empezar"),
    ],
)
def test_fechas_no_validas(
    cliente, clienta_con_recorrido, actual, nuevo, dias, mensaje
):
    tarea_id = preparar_tarea(cliente, clienta_con_recorrido, actual)
    antes = leer_tarea(tarea_id)
    respuesta = cliente.patch(
        f"/api/tareas/{tarea_id}",
        json={"estado": nuevo, "fecha": dia(dias).isoformat()},
    )
    assert respuesta.status_code == 422
    assert respuesta.json()["detail"].startswith(mensaje)
    if dias == -6:
        assert f"{dia(-5):%d/%m/%Y}" in respuesta.json()["detail"]
    assert leer_tarea(tarea_id) == antes


def cerrar_recorrido(cliente_id):
    # La aplicación todavía no permite cerrarlo, así que se hace por SQL.
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE cliente_id = %s",
            (cliente_id,),
        )


# Con el recorrido abierto, todos estos cambios serían válidos.
@pytest.mark.parametrize(
    ("actual", "nuevo"),
    [
        ("pendiente", "en_curso"),
        ("en_curso", "hecha"),
        ("pendiente", "omitida"),
        ("hecha", "en_curso"),
        ("hecha", "pendiente"),
    ],
)
def test_recorrido_cerrado(cliente, clienta_con_recorrido, actual, nuevo):
    tarea_id = preparar_tarea(cliente, clienta_con_recorrido, actual)
    cerrar_recorrido(clienta_con_recorrido)
    antes = leer_tarea(tarea_id)
    respuesta = cliente.patch(f"/api/tareas/{tarea_id}", json={"estado": nuevo})
    assert respuesta.status_code == 409
    assert (
        respuesta.json()["detail"]
        == "El recorrido está cerrado y no se puede modificar."
    )
    assert leer_tarea(tarea_id) == antes


def test_un_recorrido_cerrado_no_bloquea_el_nuevo(cliente, clienta_con_recorrido):
    antigua = tareas_del_recorrido(cliente, clienta_con_recorrido)[0]["id"]
    cerrar_recorrido(clienta_con_recorrido)
    with conectar() as db:
        perfil_id = db.execute(
            "SELECT perfil_id FROM asignacion WHERE cliente_id = %s",
            (clienta_con_recorrido,),
        ).fetchone()[0]
    asignar = cliente.post(
        f"/api/clientas/{clienta_con_recorrido}/asignaciones",
        json={"perfil_id": perfil_id},
    )
    assert asignar.status_code == 201

    nueva = tareas_del_recorrido(cliente, clienta_con_recorrido)[0]["id"]
    assert nueva != antigua
    empezar = {"estado": "en_curso"}
    assert cliente.patch(f"/api/tareas/{nueva}", json=empezar).status_code == 200
    assert cliente.patch(f"/api/tareas/{antigua}", json=empezar).status_code == 409


# Pasos bloqueantes. En el perfil de crèche lo son REVISION (fase 2) y PAPELES
# (fase 4, que va en paralelo con la mudanza).
REVISION = "Revisamos tu CV y tu carta"
PAPELES = "Presenta los papeles"
FRENADA_POR_REVISION = f"Antes hay que completar «{REVISION}» (fase «CV y carta»)."


@pytest.fixture
def recorrido_temporal(cliente):
    """Clienta con un perfil de prueba: una fase con un bloqueante en medio y otra."""
    with conectar() as db:
        perfil_id, programa, origen, destino = db.execute(
            "INSERT INTO perfil (nombre, programa_id, pais_origen_id, pais_destino_id)"
            " SELECT %s, programa_id, pais_origen_id, pais_destino_id FROM perfil"
            " WHERE nombre = 'Crèche · España → Irlanda'"
            " RETURNING id, programa_id, pais_origen_id, pais_destino_id",
            (PREFIJO + "Perfil",),
        ).fetchone()
        fases = []
        for orden, pasos in enumerate((["Antes", "Bloqueante", "Después"], ["Final"])):
            fase_id = db.execute(
                "INSERT INTO fase (nombre) VALUES (%s) RETURNING id",
                (f"{PREFIJO}Fase {orden + 1}",),
            ).fetchone()[0]
            fases.append(fase_id)
            db.execute(
                "INSERT INTO perfil_fase (perfil_id, fase_id, orden) VALUES (%s, %s, %s)",
                (perfil_id, fase_id, orden + 1),
            )
            for posicion, nombre in enumerate(pasos):
                db.execute(
                    "INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de, bloqueante)"
                    " VALUES (%s, %s, %s, 'marcar', 'profe', %s)",
                    (fase_id, posicion + 1, PREFIJO + nombre, nombre == "Bloqueante"),
                )
        cliente_id = db.execute(
            "INSERT INTO cliente (programa_id, pais_origen_id, pais_destino_id) "
            "VALUES (%s, %s, %s) RETURNING id",
            (programa, origen, destino),
        ).fetchone()[0]

    try:
        respuesta = cliente.post(
            f"/api/clientas/{cliente_id}/asignaciones", json={"perfil_id": perfil_id}
        )
        assert respuesta.status_code == 201
        yield cliente_id, fases[0]
    finally:
        # El perfil, las fases y los pasos los borra la fixture «cliente».
        with conectar() as db:
            db.execute("DELETE FROM asignacion WHERE cliente_id = %s", (cliente_id,))
            db.execute("DELETE FROM cliente WHERE id = %s", (cliente_id,))


@pytest.mark.parametrize(
    ("actual", "nuevo"), [("pendiente", "en_curso"), ("en_curso", "hecha")]
)
@pytest.mark.parametrize(
    "paso", ["Ver el vídeo sobre las crèches", "Saca tu número fiscal (PPS)"]
)
def test_un_bloqueante_frena_las_fases_posteriores(
    cliente, clienta_con_recorrido, paso, actual, nuevo
):
    # Al último paso lo frenan los dos bloqueantes: el mensaje nombra el primero.
    tarea_id = preparar_tarea(cliente, clienta_con_recorrido, actual, paso)
    antes = leer_tarea(tarea_id)
    respuesta = cliente.patch(f"/api/tareas/{tarea_id}", json={"estado": nuevo})
    assert respuesta.status_code == 409
    assert respuesta.json()["detail"] == FRENADA_POR_REVISION
    assert leer_tarea(tarea_id) == antes


@pytest.mark.parametrize("paso", ["Subir tu carta", REVISION])
def test_no_frena_los_pasos_anteriores_ni_a_si_mismo(
    cliente, clienta_con_recorrido, paso
):
    url = f"/api/tareas/{buscar_tarea(cliente, clienta_con_recorrido, paso)}"
    assert cliente.patch(url, json={"estado": "en_curso"}).status_code == 200
    assert cliente.patch(url, json={"estado": "hecha"}).status_code == 200


def test_frena_los_pasos_posteriores_de_su_fase(cliente, recorrido_temporal):
    cliente_id, _ = recorrido_temporal
    empezar = {"estado": "en_curso"}
    antes = buscar_tarea(cliente, cliente_id, PREFIJO + "Antes")
    despues = buscar_tarea(cliente, cliente_id, PREFIJO + "Después")
    assert cliente.patch(f"/api/tareas/{antes}", json=empezar).status_code == 200
    respuesta = cliente.patch(f"/api/tareas/{despues}", json=empezar)
    assert respuesta.status_code == 409
    assert (
        respuesta.json()["detail"]
        == "Antes hay que completar «[test] Bloqueante» (fase «[test] Fase 1»)."
    )


def test_no_frena_la_fase_paralela_y_si_la_siguiente(cliente, clienta_con_recorrido):
    preparar_tarea(cliente, clienta_con_recorrido, "hecha", REVISION)
    paralela = buscar_tarea(cliente, clienta_con_recorrido, "Busca piso")
    siguiente = buscar_tarea(
        cliente, clienta_con_recorrido, "Saca tu número fiscal (PPS)"
    )
    empezar = {"estado": "en_curso"}
    assert cliente.patch(f"/api/tareas/{paralela}", json=empezar).status_code == 200
    respuesta = cliente.patch(f"/api/tareas/{siguiente}", json=empezar)
    assert respuesta.status_code == 409
    assert (
        respuesta.json()["detail"]
        == f"Antes hay que completar «{PAPELES}» (fase «Oferta y papeles»)."
    )


@pytest.mark.parametrize("final", ["hecha", "omitida"])
def test_deja_de_frenar_al_terminarlo(cliente, clienta_con_recorrido, final):
    bloqueante = preparar_tarea(cliente, clienta_con_recorrido, "en_curso", REVISION)
    siguiente = buscar_tarea(
        cliente, clienta_con_recorrido, "Ver el vídeo sobre las crèches"
    )
    url, empezar = f"/api/tareas/{siguiente}", {"estado": "en_curso"}
    assert cliente.patch(url, json=empezar).status_code == 409
    terminar = cliente.patch(f"/api/tareas/{bloqueante}", json={"estado": final})
    assert terminar.status_code == 200
    assert cliente.patch(url, json=empezar).status_code == 200


def test_deja_de_frenar_si_se_quita_su_fase_del_perfil(cliente, recorrido_temporal):
    cliente_id, fase_id = recorrido_temporal
    final = buscar_tarea(cliente, cliente_id, PREFIJO + "Final")
    url, empezar = f"/api/tareas/{final}", {"estado": "en_curso"}
    assert cliente.patch(url, json=empezar).status_code == 409
    with conectar() as db:
        db.execute("DELETE FROM perfil_fase WHERE fase_id = %s", (fase_id,))
    assert cliente.patch(url, json=empezar).status_code == 200


@pytest.mark.parametrize(
    ("actual", "nuevo"),
    [
        ("pendiente", "omitida"),
        ("en_curso", "omitida"),
        ("en_curso", "pendiente"),
        ("hecha", "en_curso"),
        ("hecha", "pendiente"),
        ("omitida", "pendiente"),
    ],
)
def test_una_tarea_frenada_se_puede_omitir_y_deshacer(
    cliente, clienta_con_recorrido, actual, nuevo
):
    tarea_id = preparar_tarea(cliente, clienta_con_recorrido, actual, "Busca piso")
    respuesta = cliente.patch(f"/api/tareas/{tarea_id}", json={"estado": nuevo})
    assert respuesta.status_code == 200
    assert respuesta.json()["estado"] == nuevo


@pytest.mark.parametrize(
    ("actual", "nuevo"),
    [("hecha", "en_curso"), ("hecha", "pendiente"), ("omitida", "pendiente")],
)
def test_deshacer_un_bloqueante_avisa_de_las_posteriores(
    cliente, clienta_con_recorrido, actual, nuevo
):
    bloqueante = preparar_tarea(cliente, clienta_con_recorrido, actual, REVISION)
    # Un paso anterior y otro omitido, que no deben salir en el aviso.
    preparar_tarea(cliente, clienta_con_recorrido, "hecha", "Subir tu CV")
    preparar_tarea(cliente, clienta_con_recorrido, "omitida", "Ensayo de entrevista")
    esperadas = []
    for nombre, estado in (
        ("Ver el vídeo sobre las crèches", "hecha"),
        ("Primer contacto con crèches", "en_curso"),
        ("Busca piso", "en_curso"),
    ):
        tarea_id = preparar_tarea(cliente, clienta_con_recorrido, estado, nombre)
        esperadas.append({"id": tarea_id, "nombre": nombre, "estado": estado})
    antes = [leer_tarea(tarea["id"]) for tarea in esperadas]

    respuesta = cliente.patch(f"/api/tareas/{bloqueante}", json={"estado": nuevo})
    assert respuesta.status_code == 200
    assert respuesta.json()["posteriores_afectadas"] == esperadas
    assert [leer_tarea(tarea["id"]) for tarea in esperadas] == antes

    # La que estaba en curso no se puede completar hasta terminar el bloqueante.
    completar = cliente.patch(f"/api/tareas/{tarea_id}", json={"estado": "hecha"})
    assert completar.status_code == 409
    assert completar.json()["detail"] == FRENADA_POR_REVISION


def test_deshacer_un_paso_normal_no_avisa(cliente, clienta_con_recorrido):
    tarea_id = preparar_tarea(cliente, clienta_con_recorrido, "hecha", "Subir tu CV")
    preparar_tarea(cliente, clienta_con_recorrido, "hecha", "Subir tu carta")
    respuesta = cliente.patch(f"/api/tareas/{tarea_id}", json={"estado": "en_curso"})
    assert respuesta.status_code == 200
    assert respuesta.json()["posteriores_afectadas"] == []
