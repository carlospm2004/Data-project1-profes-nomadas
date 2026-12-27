"""GET y HEAD de ficheros compatibles con VerFichero y apertura segura."""

import os
from urllib.parse import unquote

import anyio
import pytest

from app import almacenamiento
from app.documentos import DescargaDocumento
from tests import test_documentos as datos_documentos
from tests.conftest import conectar
from tests.test_documentos import documentos, subir

entrega = datos_documentos.entrega


def test_contrato_get_describe_fichero_binario_y_no_json(entrega):
    contrato = entrega.api.get("/openapi.json").json()
    respuestas = contrato["paths"]["/api/documentos/{documento_id}/fichero"]["get"][
        "responses"
    ]
    formatos = respuestas["200"]["content"]
    assert "application/json" not in formatos
    assert formatos["application/pdf"]["schema"]["format"] == "binary"
    assert formatos["application/msword"]["schema"]["format"] == "binary"
    assert "404" in respuestas


@pytest.mark.parametrize("metodo", ["GET", "HEAD"])
@pytest.mark.parametrize(
    ("nombre", "mime", "disposicion"),
    [
        ("guía.docx", "application/pdf", "inline"),
        ("imagen.png", "image/png", "inline"),
        ("foto.jpg", "image/jpeg", "inline"),
        ("parece.pdf", "application/msword", "attachment"),
        (
            "informe.docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "attachment",
        ),
    ],
)
def test_visualizacion_por_formato_y_nombre_original(
    entrega, metodo, nombre, mime, disposicion
):
    documento = subir(entrega, nombre=nombre, mime=mime).json()["id"]
    respuesta = entrega.api.request(metodo, f"/api/documentos/{documento}/fichero")
    assert respuesta.status_code == 200
    assert respuesta.headers["content-type"] == mime
    assert int(respuesta.headers["content-length"]) == len(datos_documentos.PDF)
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.headers["x-content-type-options"] == "nosniff"
    cabecera = respuesta.headers["content-disposition"]
    assert cabecera.startswith(disposicion + ";")
    assert nombre in unquote(cabecera)
    assert documentos(entrega)[0]["ruta_bucket"] not in cabecera
    assert respuesta.content == (datos_documentos.PDF if metodo == "GET" else b"")


def test_head_abre_y_cierra_sin_leer_y_con_las_cabeceras_de_get(entrega, monkeypatch):
    documento = subir(entrega).json()["id"]
    url = f"/api/documentos/{documento}/fichero"
    get = entrega.api.get(url)
    abrir_original = anyio.open_file
    abiertos = []
    descriptores = []

    async def no_leer(*args, **kwargs):
        raise AssertionError("HEAD no debe leer el fichero")

    async def registrar_apertura(*args, **kwargs):
        fichero = await abrir_original(*args, **kwargs)
        abiertos.append(fichero)
        descriptores.append(fichero.wrapped.fileno())
        monkeypatch.setattr(fichero, "read", no_leer)
        return fichero

    monkeypatch.setattr(anyio, "open_file", registrar_apertura)
    respuesta = entrega.api.head(url)
    assert respuesta.status_code == 200 and respuesta.content == b""
    assert dict(respuesta.headers) == dict(get.headers)
    assert len(abiertos) == 1 and abiertos[0].wrapped.closed
    with pytest.raises(OSError):
        os.fstat(descriptores[0])


def test_head_ignora_rango_y_describe_el_fichero_entero(entrega):
    documento = subir(entrega).json()["id"]
    respuesta = entrega.api.head(
        f"/api/documentos/{documento}/fichero", headers={"Range": "bytes=0-4"}
    )
    assert respuesta.status_code == 200
    assert respuesta.content == b""
    assert int(respuesta.headers["content-length"]) == len(datos_documentos.PDF)
    assert "content-range" not in respuesta.headers


@pytest.mark.parametrize("causa", ["documento", "fichero", "clave", "permisos"])
def test_head_no_anuncia_un_fichero_no_disponible(entrega, monkeypatch, causa):
    documento = subir(entrega).json()["id"]
    if causa == "documento":
        documento = 0
    elif causa == "fichero":
        almacenamiento.borrar(documentos(entrega)[0]["ruta_bucket"])
    elif causa == "clave":
        with conectar() as db:
            db.execute(
                "UPDATE documento SET ruta_bucket = '../privado.pdf' WHERE id = %s",
                (documento,),
            )
    else:

        def sin_acceso(clave):
            raise PermissionError("Ruta interna de prueba")

        monkeypatch.setattr(almacenamiento, "abrir", sin_acceso)
    respuesta = entrega.api.head(f"/api/documentos/{documento}/fichero")
    assert respuesta.status_code == 404
    assert respuesta.content == b""


def test_head_interrumpido_cierra_el_descriptor_antes_de_salir(entrega, monkeypatch):
    subir(entrega)
    ruta = almacenamiento.abrir(documentos(entrega)[0]["ruta_bucket"])
    abrir_original = anyio.open_file
    abiertos = []

    async def registrar_apertura(*args, **kwargs):
        fichero = await abrir_original(*args, **kwargs)
        abiertos.append(fichero)
        return fichero

    monkeypatch.setattr(anyio, "open_file", registrar_apertura)

    async def recibir():
        raise AssertionError("HEAD no necesita recibir datos del cliente")

    async def enviar(mensaje):
        assert abiertos and not abiertos[0].wrapped.closed
        if mensaje["type"] == "http.response.start":
            raise OSError("Desconexión de prueba al enviar cabeceras")

    scope = {
        "type": "http",
        "method": "HEAD",
        "headers": [],
        "asgi": {"spec_version": "2.4"},
    }
    with pytest.raises(OSError, match="Desconexión de prueba"):
        anyio.run(DescargaDocumento(ruta), scope, recibir, enviar)
    assert len(abiertos) == 1 and abiertos[0].wrapped.closed
