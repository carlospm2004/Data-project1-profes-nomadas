"""Tests de la ficha de una clienta: alta, consulta, edición y lista del equipo."""

from datetime import date, timedelta
from types import SimpleNamespace

import pytest

from tests.conftest import conectar
from tests.test_tareas import dia, recorrido  # noqa: F401 (recorrido es una fixture)

URL = "/api/clientas"
NO_EXISTE = f"{URL}/999999"


@pytest.fixture
def altas(cliente):
    """Da de alta clientas de prueba y las borra al acabar."""
    with conectar() as db:
        catalogo = db.execute(
            "SELECT programa_id, pais_origen_id, pais_destino_id FROM perfil"
            " WHERE nombre = 'Crèche · España → Irlanda'"
        ).fetchone()
        laura, clienta = db.execute(
            "SELECT min(id) FILTER (WHERE rol = 'admin'),"
            " min(id) FILTER (WHERE rol = 'clienta') FROM usuario"
        ).fetchone()
    datos = {
        "nombre": "Marina",
        "apellidos": "Prueba",
        "email": "marina@test.example.com",
        **dict(zip(("programa_id", "pais_origen_id", "pais_destino_id"), catalogo)),
    }
    ids = []

    def crear(**cambios):
        respuesta = cliente.post(URL, json={**datos, **cambios})
        if respuesta.status_code == 201:
            ids.append(respuesta.json()["id"])
        return respuesta

    yield SimpleNamespace(
        api=cliente, crear=crear, datos=datos, admin=laura, clienta=clienta
    )
    with conectar() as db:
        db.execute("DELETE FROM asignacion WHERE cliente_id = ANY(%s)", (ids,))
        db.execute("DELETE FROM cliente WHERE id = ANY(%s)", (ids,))


def contar_clientas():
    with conectar() as db:
        return db.execute("SELECT count(*) FROM cliente").fetchone()[0]


def historial(cliente_id):
    with conectar() as db:
        return db.execute(
            "SELECT estado, fecha FROM cambio_estado WHERE cliente_id = %s"
            " ORDER BY fecha, id",
            (cliente_id,),
        ).fetchall()


def test_alta_con_lo_minimo(altas):
    respuesta = altas.crear()
    assert respuesta.status_code == 201
    ficha = respuesta.json()
    assert altas.datos.items() <= ficha.items()
    assert (ficha["programa"], ficha["origen"], ficha["destino"]) == (
        "crèche",
        "España",
        "Irlanda",
    )
    hoy = dia(0)
    assert ficha["estado"] == "activa"
    assert ficha["fecha_alta"] == ficha["estado_desde"] == hoy.isoformat()
    vacios = ("telefono", "responsable", "nivel_ingles", "titulacion", "perfil")
    assert all(ficha[campo] is None for campo in vacios)
    assert historial(ficha["id"]) == [("activa", hoy)]
    assert altas.api.get(f"{URL}/{ficha['id']}").json() == ficha
    assert ficha["id"] in [c["id"] for c in altas.api.get(URL).json()]


def test_alta_con_todos_los_datos(altas):
    alta, salida = dia(-30), dia(60)
    opcionales = {
        "telefono": "+34 600 000 099",
        "responsable_id": altas.admin,
        "nivel_ingles": "B2",
        "titulacion": "Grado",
        "objetivo": "Trabajar en Dublín",
        "fecha_alta": alta.isoformat(),
        "fecha_prevista_salida": salida.isoformat(),
    }
    ficha = altas.crear(**opcionales).json()
    assert opcionales.items() <= ficha.items()
    assert ficha["responsable"] == "Laura"
    assert historial(ficha["id"]) == [("activa", alta)]


def test_alta_limpia_los_espacios(altas):
    ficha = altas.crear(nombre="  Marina ", telefono="  ").json()
    assert ficha["nombre"] == "Marina" and ficha["telefono"] is None


def test_un_email_repetido_no_deja_nada_a_medias(altas):
    assert altas.crear().status_code == 201
    antes = contar_clientas()
    respuesta = altas.crear(email="MARINA@test.example.com")
    assert respuesta.status_code == 409
    assert respuesta.json()["detail"] == "Ya hay una clienta con ese email."
    assert contar_clientas() == antes


@pytest.mark.parametrize(
    "cambios, mensaje",
    [
        ({"programa_id": 32000}, "El programa o el país elegido no existe."),
        ({"pais_destino_id": 32000}, "El programa o el país elegido no existe."),
        (
            {"responsable_id": 999999},
            "La responsable tiene que ser una persona del equipo.",
        ),
        (
            {"fecha_alta": (date.today() + timedelta(days=2)).isoformat()},
            "La fecha de alta no puede ser futura.",
        ),
        ({"nombre": "  "}, None),
        ({"email": "marina"}, None),
        ({"nivel_ingles": "D1"}, None),
        ({"programa_id": 99999999}, None),
        ({"crm_id": "CRM-1"}, None),
        ({"estado": "colocada"}, None),
    ],
)
def test_datos_no_validos(altas, cambios, mensaje):
    ficha = altas.crear().json()
    antes = contar_clientas()
    for respuesta in (
        altas.crear(**{"email": "otra@test.example.com", **cambios}),
        altas.api.patch(f"{URL}/{ficha['id']}", json=cambios),
    ):
        assert respuesta.status_code == 422
        if mensaje:
            assert respuesta.json()["detail"] == mensaje
    assert contar_clientas() == antes
    assert altas.api.get(f"{URL}/{ficha['id']}").json() == ficha


def test_la_responsable_no_puede_ser_otra_clienta(altas):
    respuesta = altas.crear(responsable_id=altas.clienta)
    assert respuesta.status_code == 422
    assert "equipo" in respuesta.json()["detail"]


def test_falta_un_dato_obligatorio(altas):
    sin_email = {c: v for c, v in altas.datos.items() if c != "email"}
    assert altas.api.post(URL, json=sin_email).status_code == 422


def test_editar_cambia_solo_lo_que_se_envia(altas):
    ficha = altas.crear(titulacion="Grado", telefono="600").json()
    url = f"{URL}/{ficha['id']}"
    cambios = {
        "email": "nueva@test.example.com",
        "nivel_ingles": "C1",
        "telefono": None,
    }
    respuesta = altas.api.patch(url, json=cambios)
    assert respuesta.status_code == 200
    assert respuesta.json() == {**ficha, **cambios}
    assert altas.api.get(url).json() == {**ficha, **cambios}
    assert altas.api.patch(url, json={}).json() == {**ficha, **cambios}


def test_editar_con_el_email_de_otra_no_guarda_nada(altas):
    altas.crear()
    otra = altas.crear(email="otra@test.example.com").json()
    respuesta = altas.api.patch(
        f"{URL}/{otra['id']}",
        json={"email": altas.datos["email"], "titulacion": "Grado"},
    )
    assert respuesta.status_code == 409
    assert altas.api.get(f"{URL}/{otra['id']}").json() == otra


def test_un_obligatorio_no_se_puede_vaciar(altas):
    ficha = altas.crear().json()
    respuesta = altas.api.patch(f"{URL}/{ficha['id']}", json={"apellidos": None})
    assert respuesta.status_code == 422
    assert respuesta.json()["detail"] == "«apellidos» no puede estar vacío."


def test_mover_la_fecha_de_alta_mueve_su_primer_estado(altas):
    ficha = altas.crear().json()
    url = f"{URL}/{ficha['id']}"
    nueva = dia(-10)
    respuesta = altas.api.patch(url, json={"fecha_alta": nueva.isoformat()})
    assert respuesta.json()["estado_desde"] == nueva.isoformat()
    assert historial(ficha["id"]) == [("activa", nueva)]


def test_el_alta_no_puede_ir_despues_de_lo_que_vino_luego(recorrido):  # noqa: F811
    url = f"{URL}/{recorrido.cliente_id}"
    respuesta = recorrido.api.patch(url, json={"fecha_alta": dia(-29).isoformat()})
    assert respuesta.status_code == 422
    assert "cuando empezó su recorrido" in respuesta.json()["detail"]
    with conectar() as db:
        db.execute(
            "INSERT INTO cambio_estado (cliente_id, estado, fecha) VALUES"
            " (%(id)s, 'activa', current_date - 60), (%(id)s, 'pausada', current_date - 50)",
            {"id": recorrido.cliente_id},
        )
    respuesta = recorrido.api.patch(url, json={"fecha_alta": dia(-40).isoformat()})
    assert respuesta.status_code == 422
    assert "cuando cambió de estado" in respuesta.json()["detail"]


@pytest.mark.parametrize("estado", ["activa", "colocada"])
def test_con_perfil_no_cambia_el_programa_ni_el_viaje(
    recorrido,  # noqa: F811
    estado,
):
    """Una colocada tampoco: si vuelve a activa, recupera su recorrido."""
    with conectar() as db:
        noruega = db.execute("SELECT id FROM pais WHERE codigo_iso = 'NO'").fetchone()[
            0
        ]
        if estado == "colocada":
            db.execute(
                "UPDATE asignacion SET fecha_fin = current_date WHERE cliente_id = %s",
                (recorrido.cliente_id,),
            )
        db.execute(
            "UPDATE cliente SET estado = %s WHERE id = %s",
            (estado, recorrido.cliente_id),
        )
    url = f"{URL}/{recorrido.cliente_id}"
    ficha = recorrido.api.get(url).json()
    respuesta = recorrido.api.patch(url, json={"pais_destino_id": noruega})
    assert respuesta.status_code == 409
    assert "mientras tenga un perfil asignado" in respuesta.json()["detail"]
    # Enviar el mismo valor, como hará el formulario, no es cambiarlo.
    igual = {"pais_destino_id": ficha["pais_destino_id"], "nivel_ingles": "C1"}
    assert recorrido.api.patch(url, json=igual).status_code == 200


def test_sin_perfil_si_cambia_el_programa(altas):
    ficha = altas.crear().json()
    programas = altas.api.get("/api/programas").json()
    otro = next(p for p in programas if p["id"] != ficha["programa_id"])
    respuesta = altas.api.patch(
        f"{URL}/{ficha['id']}", json={"programa_id": otro["id"]}
    )
    assert respuesta.json()["programa"] == otro["nombre"]


def test_una_baja_no_se_puede_editar(cliente):
    with conectar() as db:
        rocio = db.execute("SELECT id FROM cliente WHERE estado = 'baja'").fetchone()[0]
    ficha = cliente.get(f"{URL}/{rocio}").json()
    assert ficha["nombre"] is None and ficha["email"] is None
    respuesta = cliente.patch(f"{URL}/{rocio}", json={"titulacion": "Grado"})
    assert respuesta.status_code == 409
    assert "de baja" in respuesta.json()["detail"]


def test_clienta_que_no_existe(cliente):
    assert cliente.get(NO_EXISTE).status_code == 404
    assert cliente.patch(NO_EXISTE, json={"nivel_ingles": "C1"}).status_code == 404


def test_el_equipo_son_los_admin_activos(cliente):
    with conectar() as db:
        db.execute(
            "INSERT INTO usuario (auth_uid, rol, nombre, activo)"
            " VALUES ('test-inactiva', 'admin', 'Inactiva', false)"
        )
    try:
        equipo = cliente.get("/api/equipo").json()
    finally:
        with conectar() as db:
            db.execute("DELETE FROM usuario WHERE auth_uid = 'test-inactiva'")
    assert [p["nombre"] for p in equipo] == ["Carles", "Laura", "Marta"]
    assert all(p["id"] for p in equipo)
