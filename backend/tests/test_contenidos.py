"""Tests de la API de contenidos (backend/app/contenidos.py)."""

import struct

import pytest

from app import almacenamiento
from tests.conftest import PREFIJO, conectar

PDF = b"%PDF-1.4 documento de prueba"


def caja(tipo: bytes, datos: bytes) -> bytes:
    return struct.pack(">I", 8 + len(datos)) + tipo + datos


def mp4(segundos: float) -> bytes:
    """MP4 mínimo, sin imagen, que solo declara su duración (caja mvhd)."""
    escala = 1000
    mvhd = (
        struct.pack(">IIIII", 0, 0, 0, escala, int(segundos * escala))
        + struct.pack(">IH", 0x00010000, 0x0100)
        + b"\0" * 10
        + struct.pack(">9I", 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
        + b"\0" * 24
        + struct.pack(">I", 2)
    )
    return caja(b"ftyp", b"isom\0\0\x02\0isommp41") + caja(b"moov", caja(b"mvhd", mvhd))


def crear_documento(cliente, titulo="Guía", datos=PDF, tipo_mime="application/pdf"):
    return cliente.post(
        "/api/contenidos",
        data={"tipo": "documento", "titulo": PREFIJO + titulo},
        files={"fichero": ("guia.pdf", datos, tipo_mime)},
    )


# --- Alta ---------------------------------------------------------------------


def test_crear_enlace(cliente):
    r = cliente.post(
        "/api/contenidos",
        data={
            "tipo": "enlace",
            "titulo": PREFIJO + "Web",
            "url_externa": "https://example.com",
        },
    )
    assert r.status_code == 201
    contenido = r.json()
    assert contenido["url_externa"] == "https://example.com"
    assert contenido["tiene_fichero"] is False


def test_crear_documento_guarda_el_fichero(cliente):
    r = crear_documento(cliente)
    assert r.status_code == 201
    contenido = r.json()
    assert contenido["tipo_mime"] == "application/pdf"
    assert contenido["tamano_bytes"] == len(PDF)
    assert contenido["tiene_fichero"] is True

    descarga = cliente.get(f"/api/contenidos/{contenido['id']}/fichero")
    assert descarga.status_code == 200
    assert descarga.content == PDF
    assert descarga.headers["content-type"] == "application/pdf"


def test_crear_video_lee_su_duracion(cliente):
    r = cliente.post(
        "/api/contenidos",
        data={"tipo": "video", "titulo": PREFIJO + "Vídeo"},
        files={"fichero": ("video.mp4", mp4(125.4), "video/mp4")},
    )
    assert r.status_code == 201
    assert r.json()["duracion_seg"] == 126  # se redondea hacia arriba


def test_video_que_no_es_mp4_valido(cliente, tmp_path):
    r = cliente.post(
        "/api/contenidos",
        data={"tipo": "video", "titulo": PREFIJO + "Roto"},
        files={"fichero": ("video.mp4", b"no es un mp4", "video/mp4")},
    )
    assert r.status_code == 422
    assert not any(tmp_path.rglob("*.mp4"))  # no deja el fichero guardado


@pytest.mark.parametrize(
    ("datos", "ficheros", "codigo"),
    [
        # Un enlace sin URL, o con una URL que no es web.
        ({"tipo": "enlace"}, None, 422),
        ({"tipo": "enlace", "url_externa": "ftp://x"}, None, 422),
        # Un enlace con fichero, o un documento sin fichero o con URL.
        (
            {"tipo": "enlace", "url_externa": "https://x"},
            {"fichero": ("a.pdf", PDF)},
            422,
        ),
        ({"tipo": "documento"}, None, 422),
        (
            {"tipo": "documento", "url_externa": "https://x"},
            {"fichero": ("a.pdf", PDF)},
            422,
        ),
        # Un tipo que no existe.
        ({"tipo": "podcast", "url_externa": "https://x"}, None, 422),
    ],
)
def test_alta_no_valida(cliente, datos, ficheros, codigo):
    if ficheros:
        ficheros = {"fichero": (*ficheros["fichero"], "application/pdf")}
    r = cliente.post(
        "/api/contenidos", data={"titulo": PREFIJO + "Mal"} | datos, files=ficheros
    )
    assert r.status_code == codigo


def test_titulo_vacio(cliente):
    r = cliente.post(
        "/api/contenidos",
        data={"tipo": "enlace", "titulo": "   ", "url_externa": "https://example.com"},
    )
    assert r.status_code == 422


def test_formato_no_permitido(cliente):
    r = crear_documento(cliente, datos=b"MZ...", tipo_mime="application/x-msdownload")
    assert r.status_code == 415


def test_fichero_demasiado_grande(cliente, monkeypatch, tmp_path):
    monkeypatch.setenv("MAXIMO_SUBIDA_MB", "1")
    r = crear_documento(cliente, datos=b"x" * (1024 * 1024 + 1))
    assert r.status_code == 413
    assert not any(tmp_path.rglob("*.pdf"))


def test_fichero_vacio(cliente):
    assert crear_documento(cliente, datos=b"").status_code == 422


# --- Listado y consulta -------------------------------------------------------


def test_listar_y_filtrar_por_tipo(cliente):
    crear_documento(cliente)
    todos = cliente.get("/api/contenidos").json()
    documentos = cliente.get("/api/contenidos", params={"tipo": "documento"}).json()
    assert any(c["titulo"] == PREFIJO + "Guía" for c in documentos)
    assert all(c["tipo"] == "documento" for c in documentos)
    assert len(todos) > len(documentos)  # los datos de prueba tienen vídeos y enlaces


def test_contenido_que_no_existe(cliente):
    assert cliente.get("/api/contenidos/999999").status_code == 404
    assert (
        cliente.patch("/api/contenidos/999999", data={"titulo": "x"}).status_code == 404
    )
    assert cliente.delete("/api/contenidos/999999").status_code == 404


@pytest.mark.parametrize(
    ("tipo_mime", "disposicion"),
    [
        ("application/pdf", "inline"),
        ("image/png", "inline"),
        ("application/msword", "attachment"),
        (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "attachment",
        ),
    ],
)
def test_un_word_se_descarga_y_lo_demas_se_ve(cliente, tipo_mime, disposicion):
    contenido = crear_documento(cliente, tipo_mime=tipo_mime).json()
    respuesta = cliente.head(f"/api/contenidos/{contenido['id']}/fichero")
    assert respuesta.headers["content-disposition"].startswith(disposicion)


def test_comprobar_el_fichero_sin_descargarlo(cliente, tmp_path):
    url = f"/api/contenidos/{crear_documento(cliente).json()['id']}/fichero"

    disponible = cliente.head(url)
    assert disponible.status_code == 200
    assert disponible.content == b""

    for fichero in tmp_path.rglob("*.pdf"):
        fichero.unlink()
    assert cliente.head(url).status_code == 404
    assert cliente.get(url).status_code == 404


def test_enlace_no_tiene_fichero(cliente):
    enlace = cliente.post(
        "/api/contenidos",
        data={
            "tipo": "enlace",
            "titulo": PREFIJO + "Web",
            "url_externa": "https://example.com",
        },
    ).json()
    assert cliente.get(f"/api/contenidos/{enlace['id']}/fichero").status_code == 404


# --- Edición ------------------------------------------------------------------


def test_editar_titulo(cliente):
    contenido = crear_documento(cliente).json()
    r = cliente.patch(
        f"/api/contenidos/{contenido['id']}", data={"titulo": PREFIJO + "Nueva"}
    )
    assert r.status_code == 200
    assert r.json()["titulo"] == PREFIJO + "Nueva"


def test_sustituir_fichero_borra_el_anterior(cliente, tmp_path):
    contenido = crear_documento(cliente).json()
    r = cliente.patch(
        f"/api/contenidos/{contenido['id']}",
        files={"fichero": ("nuevo.pdf", b"%PDF otro", "application/pdf")},
    )
    assert r.status_code == 200
    assert r.json()["tamano_bytes"] == len(b"%PDF otro")
    assert len(list(tmp_path.rglob("*.pdf"))) == 1
    assert (
        cliente.get(f"/api/contenidos/{contenido['id']}/fichero").content
        == b"%PDF otro"
    )


def test_no_se_puede_poner_url_a_un_documento(cliente):
    contenido = crear_documento(cliente).json()
    r = cliente.patch(
        f"/api/contenidos/{contenido['id']}", data={"url_externa": "https://x"}
    )
    assert r.status_code == 422


# --- Borrado ------------------------------------------------------------------


def test_borrar_borra_el_fichero(cliente, tmp_path):
    contenido = crear_documento(cliente).json()
    assert cliente.delete(f"/api/contenidos/{contenido['id']}").status_code == 204
    assert cliente.get(f"/api/contenidos/{contenido['id']}").status_code == 404
    assert not any(tmp_path.rglob("*.pdf"))


def usar_en_pasos(contenido_id: int, cuantos: int) -> list[str]:
    """Pone el contenido en los primeros pasos que no tienen ninguno."""
    with conectar() as conexion:
        filas = conexion.execute(
            "UPDATE paso SET contenido_id = %s WHERE id IN"
            " (SELECT id FROM paso WHERE contenido_id IS NULL ORDER BY id LIMIT %s)"
            " RETURNING nombre",
            (contenido_id, cuantos),
        ).fetchall()
    return [f[0] for f in filas]


def test_no_se_borra_si_lo_usa_un_paso(cliente):
    contenido = crear_documento(cliente).json()
    usar_en_pasos(contenido["id"], 1)

    r = cliente.delete(f"/api/contenidos/{contenido['id']}")
    assert r.status_code == 409
    assert "1 paso" in r.json()["detail"]
    assert cliente.get(f"/api/contenidos/{contenido['id']}").status_code == 200


def test_pasos_que_lo_usan_agrupados_por_fase(cliente):
    contenido = crear_documento(cliente).json()
    assert cliente.get(f"/api/contenidos/{contenido['id']}/pasos").json() == []

    nombres = usar_en_pasos(contenido["id"], 12)
    assert cliente.get(f"/api/contenidos/{contenido['id']}").json()["pasos"] == 12

    fases = cliente.get(f"/api/contenidos/{contenido['id']}/pasos").json()
    pasos = [p["nombre"] for f in fases for p in f["pasos"]]
    assert sorted(pasos) == sorted(nombres)
    assert len(fases) < 12  # varios pasos de la misma fase van juntos
    assert all(
        f["perfiles"] for f in fases
    )  # las fases de prueba están en algún perfil
    for fase in fases:
        ordenes = [p["orden"] for p in fase["pasos"]]
        assert ordenes == sorted(ordenes)


def test_el_listado_dice_en_cuantos_pasos_se_usa(cliente):
    contenidos = {c["titulo"]: c for c in cliente.get("/api/contenidos").json()}
    # En los datos de prueba, el vídeo de bienvenida está en un paso.
    assert contenidos["Cómo funciona el acompañamiento"]["pasos"] == 1
    assert contenidos["Web del Teaching Council"]["pasos"] >= 1


# --- Almacenamiento -----------------------------------------------------------


@pytest.mark.parametrize(
    "clave", ["../etc/passwd", "contenidos/../../x", "/etc/passwd", ""]
)
def test_almacenamiento_rechaza_claves_peligrosas(clave, tmp_path, monkeypatch):
    monkeypatch.setenv("ALMACENAMIENTO_DIR", str(tmp_path))
    with pytest.raises(ValueError):
        almacenamiento.ruta(clave)
