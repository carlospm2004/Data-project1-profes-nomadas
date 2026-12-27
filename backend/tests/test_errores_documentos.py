"""Regresiones de apertura, desconexión, entradas NUL y confirmación incierta."""

import logging
import os
from contextlib import contextmanager
from pathlib import Path

import anyio
import psycopg
import pytest
from psycopg.rows import dict_row

from app import almacenamiento
from app.db import obtener_conexion
from app.documentos import DescargaDocumento
from app.main import app
from tests import test_documentos as datos_documentos
from tests.conftest import conectar
from tests.test_documentos import documentos, subir, tareas
from tests.test_revision_documentos import revisar

entrega = datos_documentos.entrega


@pytest.mark.parametrize("metodo", ["GET", "HEAD"])
def test_fallo_en_apertura_efectiva_devuelve_404(entrega, monkeypatch, metodo):
    documento = subir(entrega).json()["id"]
    ruta = almacenamiento.abrir(documentos(entrega)[0]["ruta_bucket"])
    abrir_original = os.open
    intentos = []

    def apertura_denegada(destino, *args, **kwargs):
        if isinstance(destino, (str, os.PathLike)) and Path(destino) == ruta:
            intentos.append(destino)
            raise PermissionError("Fallo sintético durante la apertura efectiva")
        return abrir_original(destino, *args, **kwargs)

    monkeypatch.setattr(os, "open", apertura_denegada)
    respuesta = entrega.api.request(metodo, f"/api/documentos/{documento}/fichero")
    assert intentos
    assert respuesta.status_code == 404
    if metodo == "GET":
        assert respuesta.json() == {"detail": "El fichero no está disponible."}
    else:
        assert respuesta.content == b""
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.headers["x-content-type-options"] == "nosniff"
    assert "Fallo sintético" not in respuesta.text
    assert ruta.is_file()


@pytest.mark.parametrize("metodo", ["GET", "HEAD"])
def test_fallo_al_envolver_descriptor_tambien_lo_cierra(entrega, monkeypatch, metodo):
    documento = subir(entrega).json()["id"]
    descriptores = []

    async def apertura_fallida(descriptor, *args, **kwargs):
        descriptores.append(descriptor)
        raise PermissionError("No se puede utilizar el descriptor")

    monkeypatch.setattr(anyio, "open_file", apertura_fallida)
    respuesta = entrega.api.request(metodo, f"/api/documentos/{documento}/fichero")
    assert respuesta.status_code == 404
    assert descriptores
    for descriptor in descriptores:
        with pytest.raises(OSError):
            os.fstat(descriptor)


def test_descarga_normal_cierra_fichero_y_conserva_rangos(entrega, monkeypatch):
    documento = subir(entrega, nombre="prueba.pdf").json()["id"]
    abrir_original = anyio.open_file
    abiertos = []

    async def registrar_apertura(*args, **kwargs):
        fichero = await abrir_original(*args, **kwargs)
        abiertos.append(fichero)
        return fichero

    monkeypatch.setattr(anyio, "open_file", registrar_apertura)
    respuesta = entrega.api.get(
        f"/api/documentos/{documento}/fichero", headers={"Range": "bytes=0-4"}
    )
    assert respuesta.status_code == 206
    assert respuesta.content == datos_documentos.PDF[:5]
    assert respuesta.headers["accept-ranges"] == "bytes"
    assert (
        respuesta.headers["content-range"] == f"bytes 0-4/{len(datos_documentos.PDF)}"
    )
    assert respuesta.headers["content-disposition"] == 'inline; filename="prueba.pdf"'
    assert abiertos and all(f.wrapped.closed for f in abiertos)


@pytest.mark.parametrize("version", ["2.0", "2.4"])
def test_cliente_interrumpe_y_se_cierra_el_fichero(entrega, monkeypatch, version):
    subir(entrega)
    ruta = almacenamiento.abrir(documentos(entrega)[0]["ruta_bucket"])
    abrir_original = anyio.open_file
    abiertos = []

    async def registrar_apertura(*args, **kwargs):
        fichero = await abrir_original(*args, **kwargs)
        abiertos.append(fichero)
        return fichero

    monkeypatch.setattr(anyio, "open_file", registrar_apertura)
    mensajes = []

    async def ejecutar():
        cuerpo_enviado = anyio.Event()

        async def recibir():
            await cuerpo_enviado.wait()
            return {"type": "http.disconnect"}

        async def enviar(mensaje):
            mensajes.append(mensaje)
            if mensaje["type"] == "http.response.body" and mensaje.get("body"):
                cuerpo_enviado.set()
                if version == "2.4":
                    raise OSError("El cliente ha cerrado la conexión")
                await anyio.sleep_forever()

        # pathsend no debe permitir delegar la apertura hasta después de las cabeceras.
        scope = {
            "type": "http",
            "method": "GET",
            "headers": [],
            "asgi": {"spec_version": version},
            "extensions": {"http.response.pathsend": {}},
        }
        with anyio.fail_after(5):
            await DescargaDocumento(ruta, filename="prueba.pdf")(scope, recibir, enviar)

    if version == "2.4":
        with pytest.raises(OSError):
            anyio.run(ejecutar)
    else:
        anyio.run(ejecutar)
    assert [m["status"] for m in mensajes if m["type"] == "http.response.start"] == [
        200
    ]
    assert not any(m["type"] == "http.response.pathsend" for m in mensajes)
    assert abiertos and all(f.wrapped.closed for f in abiertos)


def test_fallo_lectura_tras_cabeceras_no_se_convierte_en_404(entrega, monkeypatch):
    subir(entrega, datos=b"%PDF-1.4" + b"x" * (2 * DescargaDocumento.chunk_size))
    ruta = almacenamiento.abrir(documentos(entrega)[0]["ruta_bucket"])
    abrir_original = anyio.open_file
    abiertos = []
    mensajes = []

    async def apertura_con_fallo(*args, **kwargs):
        fichero = await abrir_original(*args, **kwargs)
        abiertos.append(fichero)
        leer_original = fichero.read
        lecturas = 0

        async def leer(tamano):
            nonlocal lecturas
            lecturas += 1
            if lecturas > 1:
                raise OSError("Fallo sintético de lectura")
            return await leer_original(tamano)

        monkeypatch.setattr(fichero, "read", leer)
        return fichero

    monkeypatch.setattr(anyio, "open_file", apertura_con_fallo)

    async def recibir():
        raise AssertionError("ASGI 2.4 no necesita sondear la desconexión")

    async def enviar(mensaje):
        mensajes.append(mensaje)

    scope = {
        "type": "http",
        "method": "GET",
        "headers": [],
        "asgi": {"spec_version": "2.4"},
    }
    with pytest.raises(OSError, match="Fallo sintético de lectura"):
        anyio.run(
            DescargaDocumento(ruta, filename="prueba.pdf"), scope, recibir, enviar
        )
    assert [m["status"] for m in mensajes if m["type"] == "http.response.start"] == [
        200
    ]
    assert any(m["type"] == "http.response.body" and m.get("body") for m in mensajes)
    assert abiertos and all(f.wrapped.closed for f in abiertos)


@pytest.mark.parametrize("nombre", ["\x00", "cv\x00.pdf", "cv.pdf\x00"])
def test_nombre_nul_no_guarda_fichero_ni_documento(entrega, tmp_path, nombre):
    antes = tareas(entrega)
    # El cliente HTTP codifica NUL como el texto "%00" al usar files=.
    # Un multipart sin esa normalización comprueba la entrada real del servidor.
    limite = b"prueba-nul-documentos"
    contenido = (
        b"--"
        + limite
        + b'\r\nContent-Disposition: form-data; name="fichero"; filename="'
        + nombre.encode("utf-8")
        + b'"\r\nContent-Type: application/pdf\r\n\r\n'
        + datos_documentos.PDF
        + b"\r\n--"
        + limite
        + b"--\r\n"
    )
    respuesta = entrega.api.post(
        f"/api/tareas/{entrega.tarea_id}/documentos",
        content=contenido,
        headers={"Content-Type": "multipart/form-data; boundary=" + limite.decode()},
    )
    assert respuesta.status_code == 422
    assert "NUL" in respuesta.json()["detail"]
    assert documentos(entrega) == []
    assert list(tmp_path.iterdir()) == []
    assert tareas(entrega) == antes


def test_texto_porcentaje_00_en_nombre_no_es_un_caracter_nul(entrega):
    respuesta = subir(entrega, nombre="cv%00.pdf")
    assert respuesta.status_code == 201
    assert respuesta.json()["nombre_original"] == "cv%00.pdf"


@pytest.mark.parametrize("estado", ["aceptado", "rechazado"])
@pytest.mark.parametrize("comentario", ["\x00", "Comentario\x00sintético"])
def test_comentario_nul_no_modifica_revision_ni_tarea(entrega, estado, comentario):
    documento = subir(entrega).json()["id"]
    antes, recorrido = documentos(entrega), tareas(entrega)
    respuesta = revisar(entrega, documento, estado, comentario_revision=comentario)
    assert respuesta.status_code == 422
    assert "NUL" in respuesta.text
    assert documentos(entrega) == antes
    assert tareas(entrega) == recorrido
    assert (
        almacenamiento.abrir(antes[0]["ruta_bucket"]).read_bytes()
        == datos_documentos.PDF
    )


@pytest.mark.parametrize("confirmada", [False, True])
@pytest.mark.parametrize(
    "tipo_error", [psycopg.OperationalError, psycopg.errors.ConnectionFailure]
)
def test_resultado_desconocido_conserva_fichero_y_registra_incidente(
    entrega, tmp_path, caplog, confirmada, tipo_error
):
    antes = tareas(entrega)
    with conectar() as db:
        db.row_factory = dict_row

        class ConexionConPerdida:
            def execute(self, consulta, parametros=None):
                return db.execute(consulta, parametros)

            @contextmanager
            def transaction(self):
                with db.transaction(force_rollback=not confirmada):
                    yield
                # El cliente pierde la respuesta: desde la API son indistinguibles
                # un COMMIT aplicado y una operación que no llegó a confirmarse.
                raise tipo_error("Detalle sintético privado que no debe registrarse")

        def conexion_con_perdida():
            yield ConexionConPerdida()

        app.dependency_overrides[obtener_conexion] = conexion_con_perdida
        try:
            with caplog.at_level(logging.ERROR, logger="app.documentos"):
                with pytest.raises(tipo_error):
                    subir(entrega, nombre="nombre-personal-sintetico.pdf")
        finally:
            app.dependency_overrides.pop(obtener_conexion)
    assert len(documentos(entrega)) == int(confirmada)
    (fichero,) = list(tmp_path.rglob("*.pdf"))
    assert fichero.read_bytes() == datos_documentos.PDF
    if confirmada:
        assert almacenamiento.abrir(documentos(entrega)[0]["ruta_bucket"]) == fichero
    assert tareas(entrega) == antes
    assert "Resultado de entrega desconocido" in caplog.text
    assert f"tarea_id={entrega.tarea_id}" in caplog.text
    assert f"clave={fichero.relative_to(tmp_path).as_posix()}" in caplog.text
    assert "nombre-personal-sintetico.pdf" not in caplog.text
    assert "Detalle sintético privado" not in caplog.text


def test_conexion_cerrada_sin_excepcion_no_devuelve_exito(entrega, tmp_path, caplog):
    with conectar() as db:
        db.row_factory = dict_row

        class ConexionCerrada:
            @property
            def closed(self):
                return db.closed

            def execute(self, consulta, parametros=None):
                return db.execute(consulta, parametros)

            @contextmanager
            def transaction(self):
                with db.transaction():
                    yield
                    db.close()

        def conexion_cerrada():
            yield ConexionCerrada()

        app.dependency_overrides[obtener_conexion] = conexion_cerrada
        try:
            with caplog.at_level(logging.ERROR, logger="app.documentos"):
                with pytest.raises(psycopg.OperationalError):
                    subir(entrega)
        finally:
            app.dependency_overrides.pop(obtener_conexion)
    assert documentos(entrega) == []
    assert len(list(tmp_path.rglob("*.pdf"))) == 1
    assert "Resultado de entrega desconocido" in caplog.text


def test_error_operacional_confirmado_limpia_el_fichero(entrega, tmp_path, caplog):
    with conectar() as db:
        db.row_factory = dict_row

        class ConexionConConflicto:
            def transaction(self):
                return db.transaction()

            def execute(self, consulta, parametros=None):
                resultado = db.execute(consulta, parametros)
                if "INSERT INTO documento" in consulta:
                    db.execute(
                        "DO $$ BEGIN RAISE EXCEPTION 'Conflicto sintético' USING ERRCODE = '40001'; END $$"
                    )
                return resultado

        def conexion_con_conflicto():
            yield ConexionConConflicto()

        app.dependency_overrides[obtener_conexion] = conexion_con_conflicto
        try:
            with pytest.raises(psycopg.errors.SerializationFailure):
                subir(entrega)
        finally:
            app.dependency_overrides.pop(obtener_conexion)
    assert documentos(entrega) == []
    assert list(tmp_path.rglob("*.pdf")) == []
    assert "Resultado de entrega desconocido" not in caplog.text
