import pytest

from tests.conftest import PREFIJO, conectar


def test_listado_incluye_todas_las_clientas(cliente):
    respuesta = cliente.get("/api/clientas")
    assert respuesta.status_code == 200
    filas = respuesta.json()
    with conectar() as conexion:
        ids = conexion.execute("SELECT id FROM cliente ORDER BY id").fetchall()
    assert [fila["id"] for fila in filas] == [fila[0] for fila in ids]


def test_listado_dice_quien_es_la_responsable(cliente, ficha_temporal):
    cliente_id, _ = ficha_temporal

    def responsable():
        filas = cliente.get("/api/clientas").json()
        return next(c["responsable"] for c in filas if c["id"] == cliente_id)

    assert responsable() is None
    with conectar() as db:
        nombre = db.execute(
            "UPDATE cliente SET responsable_id = u.id FROM usuario u"
            " WHERE cliente.id = %s AND u.id = (SELECT min(id) FROM usuario)"
            " RETURNING u.nombre",
            (cliente_id,),
        ).fetchone()[0]
    assert responsable() == nombre


@pytest.fixture
def ficha_temporal():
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
        yield cliente_id, perfil_id
    finally:
        with conectar() as db:
            db.execute("DELETE FROM asignacion WHERE cliente_id = %s", (cliente_id,))
            db.execute("DELETE FROM cliente WHERE id = %s", (cliente_id,))


def test_asignar_perfil_genera_una_tarea_por_paso(cliente, ficha_temporal):
    cliente_id, perfil_id = ficha_temporal
    url = f"/api/clientas/{cliente_id}/asignaciones"
    recorrido = f"/api/clientas/{cliente_id}/recorrido"
    sin_perfil = cliente.get(recorrido).json()
    assert sin_perfil["perfil"] is None and sin_perfil["fases"] == []
    opciones = cliente.get(f"/api/clientas/{cliente_id}/perfiles").json()
    opcion = next(p for p in opciones if p["id"] == perfil_id)
    assert cliente.post(url, json={"perfil_id": 0}).status_code == 422
    respuesta = cliente.post(url, json={"perfil_id": perfil_id})
    assert respuesta.status_code == 201
    assert cliente.post(url, json={"perfil_id": perfil_id}).status_code == 409
    with conectar() as db:
        pasos = db.execute(
            "SELECT p.id FROM paso p JOIN perfil_fase pf ON pf.fase_id = p.fase_id "
            "WHERE pf.perfil_id = %s ORDER BY p.id",
            (perfil_id,),
        ).fetchall()
        tareas = db.execute(
            "SELECT paso_id FROM tarea_cliente WHERE asignacion_id = %s ORDER BY paso_id",
            (respuesta.json()["asignacion_id"],),
        ).fetchall()
    assert respuesta.json()["tareas_generadas"] == opcion["pasos"] == len(pasos) > 0
    assert tareas == pasos
    detalle = cliente.get(recorrido).json()
    assert detalle["perfil"] == opcion["nombre"]
    assert detalle["fecha_inicio"] and detalle["fecha_fin"] is None
    filas = [t for fase in detalle["fases"] for t in fase["tareas"]]
    assert len(filas) == len(pasos)
    # El primer paso empieza con el recorrido; los demás esperan.
    primera, *demas = filas
    assert primera["estado"] == "en_curso" and primera["fecha_fin"] is None
    assert primera["fecha_inicio"] == detalle["fecha_inicio"]
    assert all(t["estado"] == "pendiente" and t["fecha_inicio"] is None for t in demas)


@pytest.mark.parametrize(
    "caso, codigo, detalle",
    [
        ("desactivado", 409, "El perfil está desactivado."),
        ("programa", 409, "El programa, el origen o el destino no coinciden."),
        ("origen", 409, "El programa, el origen o el destino no coinciden."),
        ("destino", 409, "El programa, el origen o el destino no coinciden."),
        ("sin_pasos", 409, "El perfil todavía no tiene pasos."),
        ("inexistente", 404, "No se encontró el perfil."),
    ],
)
def test_rechaza_asignacion(cliente, ficha_temporal, caso, codigo, detalle):
    cliente_id, original = ficha_temporal
    with conectar() as db:
        programa, origen, destino = db.execute(
            "SELECT programa_id, pais_origen_id, pais_destino_id FROM perfil WHERE id = %s",
            (original,),
        ).fetchone()
        if caso == "programa":
            programa = db.execute(
                "SELECT id FROM programa WHERE nombre = 'primaria'"
            ).fetchone()[0]
        if caso in ("origen", "destino"):
            noruega = db.execute(
                "SELECT id FROM pais WHERE codigo_iso = 'NO'"
            ).fetchone()[0]
            if caso == "origen":
                origen = noruega
            else:
                destino = noruega

        perfil_id = db.execute(
            "INSERT INTO perfil (nombre, programa_id, pais_origen_id, pais_destino_id, activo) "
            "VALUES (%s, %s, %s, %s, %s) RETURNING id",
            (PREFIJO + caso, programa, origen, destino, caso != "desactivado"),
        ).fetchone()[0]
        if caso == "inexistente":
            db.execute("DELETE FROM perfil WHERE id = %s", (perfil_id,))
        elif caso != "sin_pasos":
            db.execute(
                "INSERT INTO perfil_fase (perfil_id, fase_id, orden) "
                "SELECT %s, fase_id, orden FROM perfil_fase WHERE perfil_id = %s",
                (perfil_id, original),
            )

    respuesta = cliente.post(
        f"/api/clientas/{cliente_id}/asignaciones", json={"perfil_id": perfil_id}
    )
    assert respuesta.status_code == codigo
    assert respuesta.json()["detail"] == detalle
    with conectar() as db:
        assert (
            db.execute(
                "SELECT 1 FROM asignacion WHERE cliente_id = %s", (cliente_id,)
            ).fetchone()
            is None
        )


def test_recorrido_cerrado(cliente, ficha_temporal):
    cliente_id, perfil_id = ficha_temporal
    url = f"/api/clientas/{cliente_id}"
    respuesta = cliente.post(f"{url}/asignaciones", json={"perfil_id": perfil_id})
    assert respuesta.status_code == 201
    asignacion = respuesta.json()["asignacion_id"]
    with conectar() as db:
        fin = db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s RETURNING fecha_fin",
            (asignacion,),
        ).fetchone()[0]
        db.execute(
            "UPDATE tarea_cliente SET estado = 'hecha', fecha_fin = current_date WHERE asignacion_id = %s",
            (asignacion,),
        )
    detalle = cliente.get(f"{url}/recorrido").json()
    assert detalle["fecha_fin"] == fin.isoformat()
    assert detalle["fases"][0]["tareas"][0]["fecha_fin"] == fin.isoformat()
    filas = cliente.get("/api/clientas").json()
    assert next(c for c in filas if c["id"] == cliente_id)["perfil"] is None
    assert (
        cliente.post(f"{url}/asignaciones", json={"perfil_id": perfil_id}).status_code
        == 201
    )
    assert cliente.get(f"{url}/recorrido").json()["fecha_fin"] is None


def test_recorrido_con_viaje_y_orden_de_fases(cliente, ficha_temporal):
    cliente_id, perfil_id = ficha_temporal
    url = f"/api/clientas/{cliente_id}"
    # El programa y el trayecto se saben aunque todavía no tenga perfil.
    detalle = cliente.get(f"{url}/recorrido").json()
    viaje = (detalle["programa"], detalle["origen"], detalle["destino"])
    assert viaje == ("crèche", "España", "Irlanda")

    cliente.post(f"{url}/asignaciones", json={"perfil_id": perfil_id})
    perfil = cliente.get(f"/api/perfiles/{perfil_id}").json()
    orden = {f["nombre"]: f["orden"] for f in perfil["fases"]}
    fases = cliente.get(f"{url}/recorrido").json()["fases"]
    assert {f["nombre"]: f["orden"] for f in fases} == orden
    # Las paralelas comparten número.
    assert len(set(orden.values())) < len(orden)


def test_clienta_inexistente(cliente):
    assert cliente.get("/api/clientas/0/recorrido").status_code == 404
