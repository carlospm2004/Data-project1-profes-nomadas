"""Tests de la baja: qué se borra, qué se queda y qué pasa si falla a medias."""

import json
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from app import almacenamiento
from tests.conftest import conectar
from tests.test_estados import cierre, clienta, historial, pasar_a, pasar_por  # noqa: F401
from tests.test_tareas import cambiar, dia, leer, recorrido  # noqa: F401

SECRETO = "ZZsecretoZZ"  # va en todos sus datos personales


@pytest.fixture
def con_datos(clienta, tmp_path):  # noqa: F811
    """La clienta con contacto, login, textos libres y dos documentos con fichero."""
    claves = [f"clientas/{clienta.cliente_id}/{n}.pdf" for n in ("cv", "titulo")]
    for clave in claves:
        fichero = tmp_path / clave
        fichero.parent.mkdir(parents=True, exist_ok=True)
        fichero.write_text(SECRETO)
    otro = tmp_path / "clientas" / "0" / "cv.pdf"  # de otra clienta
    otro.parent.mkdir(parents=True)
    otro.write_text("de otra")
    with conectar() as db:
        usuario = db.execute(
            "INSERT INTO usuario (auth_uid, rol) VALUES (%s, 'clienta') RETURNING id",
            (SECRETO,),
        ).fetchone()[0]
        db.execute(
            "UPDATE cliente SET usuario_id = %s, crm_id = %s, objetivo = %s,"
            " titulacion = %s, nivel_ingles = 'C1' WHERE id = %s",
            (usuario, *[SECRETO] * 3, clienta.cliente_id),
        )
        db.execute(
            "INSERT INTO cliente_contacto VALUES (%s, %s, %s, %s, %s)",
            (clienta.cliente_id, SECRETO, SECRETO, f"{SECRETO}@example.com", SECRETO),
        )
        # Uno ligado a un paso y otro suelto.
        for clave, tarea in zip(claves, (clienta.ids["A1"], None)):
            db.execute(
                "INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket,"
                " nombre_original, tipo_mime, tamano_bytes)"
                " VALUES (%s, %s, %s, %s, 'application/pdf', 1)",
                (clienta.cliente_id, tarea, clave, SECRETO),
            )
    clienta.ficheros = [tmp_path / clave for clave in claves]
    clienta.otro = otro
    try:
        yield clienta
    finally:
        with conectar() as db:
            db.execute("DELETE FROM usuario WHERE auth_uid = %s", (SECRETO,))


def dar_de_baja(clienta, dias=None):  # noqa: F811
    cuerpo = None if dias is None else {"fecha": dia(dias).isoformat()}
    return clienta.api.post(f"/api/clientas/{clienta.cliente_id}/baja", json=cuerpo)


def filas_con_el_secreto():
    """Busca el texto en todas las columnas de todas las tablas."""
    with conectar() as db:
        tablas = db.execute(
            "SELECT relname FROM pg_class WHERE relkind = 'r'"
            " AND relnamespace = 'public'::regnamespace"
        ).fetchall()
        return {
            tabla: n
            for (tabla,) in tablas
            if (
                n := db.execute(
                    f"SELECT count(*) FROM {tabla} t WHERE t::text ILIKE %s",
                    (f"%{SECRETO}%",),
                ).fetchone()[0]
            )
        }


def test_no_queda_ningun_dato_personal(con_datos):
    assert filas_con_el_secreto() == {
        "usuario": 1,
        "cliente": 1,
        "cliente_contacto": 1,
        "documento": 2,
    }
    respuesta = dar_de_baja(con_datos)
    assert respuesta.status_code == 200
    assert SECRETO not in json.dumps(respuesta.json())
    assert filas_con_el_secreto() == {}
    assert not any(f.exists() for f in con_datos.ficheros)
    assert con_datos.otro.exists()


def test_se_queda_su_recorrido_anonimo(con_datos):
    tareas = leer(con_datos)
    ficha = dar_de_baja(con_datos, -2).json()
    assert ficha["estado"] == "baja" and ficha["estado_desde"] == dia(-2).isoformat()
    assert ficha["nombre"] is None and ficha["email"] is None
    assert ficha["nivel_ingles"] == "C1"
    assert leer(con_datos) == tareas and cierre(con_datos) == -2
    assert historial(con_datos.cliente_id) == [("activa", -40), ("baja", -2)]
    url = f"/api/clientas/{con_datos.cliente_id}"
    for ruta in ("/recorrido", "/progreso"):
        assert con_datos.api.get(url + ruta).status_code == 200
    assert con_datos.api.get("/api/clientas").status_code == 200


def test_una_colocada_que_se_da_de_baja_conserva_cuando_se_coloco(clienta):  # noqa: F811
    pasar_por(clienta, [("colocada", -10)])
    assert dar_de_baja(clienta, -1).status_code == 200
    assert cierre(clienta) == -10
    assert historial(clienta.cliente_id)[1:] == [("colocada", -10), ("baja", -1)]


def test_una_pausada_se_puede_dar_de_baja(clienta):  # noqa: F811
    pasar_por(clienta, [("pausada", -10)])
    assert dar_de_baja(clienta).status_code == 200
    assert cierre(clienta) == 0


def test_la_baja_es_definitiva(clienta):  # noqa: F811
    assert dar_de_baja(clienta, -5).status_code == 200
    assert dar_de_baja(clienta, -6).status_code == 409
    assert pasar_a(clienta, "activa").status_code == 409
    assert cambiar(clienta, "A2", "hecha").status_code == 409
    assert historial(clienta.cliente_id)[-1] == ("baja", -5)


def test_puede_volver_con_el_mismo_email(con_datos):
    url = f"/api/clientas/{con_datos.cliente_id}"
    ficha = con_datos.api.get(url).json()
    datos = {
        campo: ficha[campo]
        for campo in ("nombre", "apellidos", "email")
        + ("programa_id", "pais_origen_id", "pais_destino_id")
    }
    assert con_datos.api.post("/api/clientas", json=datos).status_code == 409
    assert dar_de_baja(con_datos).status_code == 200
    respuesta = con_datos.api.post("/api/clientas", json=datos)
    assert respuesta.status_code == 201
    with conectar() as db:
        db.execute("DELETE FROM cliente WHERE id = %s", (respuesta.json()["id"],))


@pytest.mark.parametrize(
    "dias, mensaje",
    [
        (1, "La fecha no puede ser futura."),
        (-41, "cuando pasó a «activa»."),
        (-31, "cuando empezó su recorrido."),
    ],
)
def test_con_una_fecha_no_valida_no_se_borra_nada(con_datos, dias, mensaje):
    antes = filas_con_el_secreto()
    respuesta = dar_de_baja(con_datos, dias)
    assert respuesta.status_code == 422
    assert respuesta.json()["detail"].endswith(mensaje)
    assert filas_con_el_secreto() == antes
    assert all(f.exists() for f in con_datos.ficheros)


def test_si_falla_un_fichero_no_se_hace_la_baja_y_se_puede_repetir(
    con_datos, monkeypatch, caplog
):
    antes = filas_con_el_secreto()
    borrar = almacenamiento.borrar

    def fallar_en_el_segundo(clave):
        if clave.endswith("titulo.pdf"):
            raise PermissionError(clave)
        borrar(clave)

    with monkeypatch.context() as parche:
        parche.setattr(almacenamiento, "borrar", fallar_en_el_segundo)
        respuesta = dar_de_baja(con_datos)
    assert respuesta.status_code == 500
    assert "Vuelve a intentarlo" in respuesta.json()["detail"]
    # La base de datos sigue igual, con las rutas de los dos ficheros.
    assert filas_con_el_secreto() == antes
    assert historial(con_datos.cliente_id) == [("activa", -40)]
    assert cierre(con_datos) is None
    assert "no se ha podido borrar" in caplog.text and "titulo" not in caplog.text

    assert dar_de_baja(con_datos).status_code == 200
    assert filas_con_el_secreto() == {}
    assert not any(f.exists() for f in con_datos.ficheros)


def test_si_falla_la_base_de_datos_no_se_borran_los_ficheros(con_datos, monkeypatch):
    def fallar(*_):
        raise RuntimeError("se ha caído")

    monkeypatch.setattr("app.estados.leer_ficha", fallar)
    with pytest.raises(RuntimeError):
        dar_de_baja(con_datos)
    monkeypatch.undo()
    assert filas_con_el_secreto()["documento"] == 2
    assert all(f.exists() for f in con_datos.ficheros)


def test_un_fichero_que_ya_no_esta_no_impide_la_baja(con_datos):
    con_datos.ficheros[0].unlink()
    assert dar_de_baja(con_datos).status_code == 200


def test_baja_de_una_clienta_que_no_existe(cliente):
    assert cliente.post("/api/clientas/999999/baja").status_code == 404


def test_un_documento_que_se_esta_subiendo_tambien_se_borra(con_datos):
    """La baja espera a que acabe la entrega, que reserva antes la asignación."""
    with ThreadPoolExecutor(1) as hilo, conectar() as entrega:
        entrega.execute(
            "SELECT id FROM asignacion WHERE id = %s FOR UPDATE",
            (con_datos.asignacion_id,),
        )
        baja = hilo.submit(dar_de_baja, con_datos)
        time.sleep(0.5)
        assert not baja.done()
        entrega.execute(
            "INSERT INTO documento (cliente_id, ruta_bucket, nombre_original, tipo_mime,"
            " tamano_bytes) VALUES (%s, 'documentos/nuevo.pdf', %s, 'application/pdf', 1)",
            (con_datos.cliente_id, SECRETO),
        )
        entrega.commit()
        assert baja.result(timeout=10).status_code == 200
    assert filas_con_el_secreto() == {}
