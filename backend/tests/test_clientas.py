from tests.conftest import conectar


def test_listado_incluye_clientas_sin_asignacion_activa(cliente):
    respuesta = cliente.get("/api/clientas")
    assert respuesta.status_code == 200
    filas = respuesta.json()
    with conectar() as conexion:
        ids = conexion.execute("SELECT id FROM cliente ORDER BY id").fetchall()
    assert [fila["id"] for fila in filas] == [fila[0] for fila in ids]

    # En los datos de prueba Sara ya terminó su recorrido.
    sara = next(fila for fila in filas if fila["apellidos"] == "López Prieto")
    assert sara["perfil"] is None
    lucia = next(fila for fila in filas if fila["apellidos"] == "Martín Vega")
    assert lucia["perfil"] == "Crèche · España → Irlanda"
    assert lucia["destino"] == "Irlanda"
    assert lucia["programa"] == "crèche"
