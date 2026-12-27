"""API de contenidos: el material de los recorridos (vídeos, documentos y enlaces).

Los vídeos y documentos se suben como fichero y se guardan con el módulo
almacenamiento; los enlaces solo guardan su URL. La tabla es `contenido`
(ver docs/modelo-de-datos/diccionario.md).
"""

import math
import os
from datetime import datetime
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from mutagen import MutagenError
from mutagen.mp4 import MP4
from pydantic import BaseModel

from app import almacenamiento
from app.db import obtener_conexion

router = APIRouter(prefix="/api/contenidos", tags=["contenidos"])

Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]
Tipo = Literal["video", "documento", "enlace"]

# Cloud Run no acepta peticiones de más de 32 MB, así que es el máximo que
# tiene sentido. Los vídeos más grandes tendrán que subirse directamente al
# bucket con una URL firmada cuando llegue Cloud Storage.
MAXIMO_POR_DEFECTO = 32 * 1024 * 1024

# Tipos de fichero permitidos para cada tipo de contenido, con su extensión.
# Los vídeos solo en MP4: se ven en cualquier navegador y se puede leer su duración.
FORMATOS: dict[str, dict[str, str]] = {
    "video": {"video/mp4": "mp4"},
    "documento": {
        "application/pdf": "pdf",
        "application/msword": "doc",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
        "image/png": "png",
        "image/jpeg": "jpg",
    },
}

# Los navegadores no saben enseñar un Word: se descarga.
SE_DESCARGAN = {"doc", "docx"}

# Cómo se nombra cada tipo en los mensajes de error.
NOMBRE = {"video": "vídeo", "documento": "documento", "enlace": "enlace"}

COLUMNAS = """
    id, tipo, titulo, url_externa, tipo_mime, tamano_bytes, duracion_seg, fecha_subida,
    ruta_bucket IS NOT NULL AS tiene_fichero,
    (SELECT count(*) FROM paso WHERE paso.contenido_id = contenido.id) AS pasos
"""


class Contenido(BaseModel):
    id: int
    tipo: Tipo
    titulo: str
    url_externa: str | None
    tipo_mime: str | None
    tamano_bytes: int | None
    duracion_seg: int | None
    fecha_subida: datetime
    tiene_fichero: bool
    pasos: int  # en cuántos pasos se usa


class PasoQueLoUsa(BaseModel):
    id: int
    nombre: str
    orden: int


class FaseQueLoUsa(BaseModel):
    """Una fase con los pasos que usan el contenido y los perfiles que llevan la fase."""

    id: int
    nombre: str
    pais: str | None  # vacía si la fase es común a todos los países
    perfiles: list[str]
    pasos: list[PasoQueLoUsa]


def maximo_bytes() -> int:
    """Tamaño máximo de subida (variable MAXIMO_SUBIDA_MB, en megas)."""
    megas = os.getenv("MAXIMO_SUBIDA_MB")
    return int(megas) * 1024 * 1024 if megas else MAXIMO_POR_DEFECTO


def error(codigo: int, mensaje: str) -> HTTPException:
    return HTTPException(status_code=codigo, detail=mensaje)


def validar_titulo(titulo: str) -> str:
    titulo = titulo.strip()
    if not titulo:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "El título no puede estar vacío."
        )
    return titulo


def validar_url(url: str) -> str:
    url = url.strip()
    if not url.startswith(("https://", "http://")):
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "La URL tiene que empezar por https:// o http://.",
        )
    return url


def guardar_fichero(tipo: str, fichero: UploadFile) -> dict:
    """Guarda el fichero y devuelve los campos de la tabla que salen de él.
    Si no es válido, no deja nada guardado."""
    formatos = FORMATOS[tipo]
    if fichero.content_type not in formatos:
        permitidos = ", ".join(formatos.values())
        raise error(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            f"Formato no permitido para un {NOMBRE[tipo]}. Formatos válidos: {permitidos}.",
        )
    maximo = maximo_bytes()
    try:
        clave, tamano = almacenamiento.guardar(
            fichero.file, "contenidos", formatos[fichero.content_type], maximo
        )
    except almacenamiento.FicheroDemasiadoGrande:
        raise error(
            status.HTTP_413_CONTENT_TOO_LARGE,
            f"El fichero supera el máximo de {maximo // (1024 * 1024)} MB.",
        ) from None
    if tamano == 0:
        almacenamiento.borrar(clave)
        raise error(status.HTTP_422_UNPROCESSABLE_CONTENT, "El fichero está vacío.")

    duracion = None
    if tipo == "video":
        try:
            segundos = MP4(almacenamiento.abrir(clave)).info.length
        except MutagenError:
            segundos = 0
        if not segundos:
            almacenamiento.borrar(clave)
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "No se ha podido leer la duración del vídeo. ¿Es un MP4 válido?",
            )
        duracion = max(1, math.ceil(segundos))

    return {
        "ruta_bucket": clave,
        "tipo_mime": fichero.content_type,
        "tamano_bytes": tamano,
        "duracion_seg": duracion,
    }


def buscar(conexion: psycopg.Connection, contenido_id: int) -> dict:
    fila = conexion.execute(
        f"SELECT {COLUMNAS}, ruta_bucket FROM contenido WHERE id = %s", (contenido_id,)
    ).fetchone()
    if fila is None:
        raise error(status.HTTP_404_NOT_FOUND, "El contenido no existe.")
    return fila


@router.get("")
def listar_contenidos(conexion: Conexion, tipo: Tipo | None = None) -> list[Contenido]:
    return conexion.execute(
        f"SELECT {COLUMNAS} FROM contenido"
        " WHERE %(tipo)s::text IS NULL OR tipo = %(tipo)s ORDER BY titulo, id",
        {"tipo": tipo},
    ).fetchall()


@router.get("/{contenido_id}")
def ver_contenido(contenido_id: int, conexion: Conexion) -> Contenido:
    return buscar(conexion, contenido_id)


@router.post("", status_code=status.HTTP_201_CREATED)
def crear_contenido(
    conexion: Conexion,
    tipo: Annotated[Tipo, Form()],
    titulo: Annotated[str, Form()],
    url_externa: Annotated[str | None, Form()] = None,
    fichero: Annotated[UploadFile | None, File()] = None,
) -> Contenido:
    """Un enlace lleva url_externa; un vídeo o un documento, su fichero."""
    titulo = validar_titulo(titulo)
    if tipo == "enlace":
        if fichero is not None or not url_externa:
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "Un enlace lleva una URL y ningún fichero.",
            )
        campos = {"url_externa": validar_url(url_externa)}
    else:
        if fichero is None or url_externa:
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"Un {NOMBRE[tipo]} lleva un fichero y ninguna URL.",
            )
        campos = guardar_fichero(tipo, fichero)

    campos |= {"tipo": tipo, "titulo": titulo}
    try:
        nuevo = conexion.execute(
            f"INSERT INTO contenido ({', '.join(campos)})"
            f" VALUES ({', '.join(f'%({c})s' for c in campos)}) RETURNING {COLUMNAS}",
            campos,
        ).fetchone()
        conexion.commit()
        return nuevo
    except BaseException:
        if "ruta_bucket" in campos:
            almacenamiento.borrar(campos["ruta_bucket"])
        raise


@router.patch("/{contenido_id}")
def editar_contenido(
    contenido_id: int,
    conexion: Conexion,
    titulo: Annotated[str | None, Form()] = None,
    url_externa: Annotated[str | None, Form()] = None,
    fichero: Annotated[UploadFile | None, File()] = None,
) -> Contenido:
    """Cambia el título y, según el tipo, la URL o el fichero. El tipo no cambia."""
    actual = buscar(conexion, contenido_id)
    campos: dict = {}
    if titulo is not None:
        campos["titulo"] = validar_titulo(titulo)
    if url_externa is not None:
        if actual["tipo"] != "enlace":
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "Solo los enlaces llevan URL."
            )
        campos["url_externa"] = validar_url(url_externa)
    if fichero is not None:
        if actual["tipo"] == "enlace":
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "Un enlace no lleva fichero."
            )
        campos |= guardar_fichero(actual["tipo"], fichero)
    if not campos:
        return actual

    try:
        nuevo = conexion.execute(
            f"UPDATE contenido SET {', '.join(f'{c} = %({c})s' for c in campos)}"
            f" WHERE id = %(id)s RETURNING {COLUMNAS}",
            campos | {"id": contenido_id},
        ).fetchone()
        conexion.commit()
    except BaseException:
        if "ruta_bucket" in campos:
            almacenamiento.borrar(campos["ruta_bucket"])
        raise
    # El fichero anterior se borra solo cuando el nuevo ya está guardado.
    if "ruta_bucket" in campos and actual["ruta_bucket"]:
        almacenamiento.borrar(actual["ruta_bucket"])
    return nuevo


@router.get("/{contenido_id}/pasos")
def pasos_que_lo_usan(contenido_id: int, conexion: Conexion) -> list[FaseQueLoUsa]:
    """Dónde se usa el contenido, agrupado por fase, para que se lea bien
    aunque sean muchos pasos."""
    buscar(conexion, contenido_id)
    return conexion.execute(
        """
        SELECT
            f.id,
            f.nombre,
            pa.nombre AS pais,
            coalesce((
                SELECT array_agg(pe.nombre ORDER BY pe.nombre)
                FROM perfil_fase AS pf JOIN perfil AS pe ON pe.id = pf.perfil_id
                WHERE pf.fase_id = f.id
            ), '{}') AS perfiles,
            json_agg(
                json_build_object('id', p.id, 'nombre', p.nombre, 'orden', p.orden)
                ORDER BY p.orden
            ) AS pasos
        FROM paso AS p
        JOIN fase AS f ON f.id = p.fase_id
        LEFT JOIN pais AS pa ON pa.id = f.pais_id
        WHERE p.contenido_id = %s
        GROUP BY f.id, pa.nombre
        ORDER BY f.nombre
        """,
        (contenido_id,),
    ).fetchall()


@router.delete("/{contenido_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar_contenido(contenido_id: int, conexion: Conexion) -> None:
    """No se puede borrar un contenido que usa algún paso: 409. Cuáles son,
    en GET /api/contenidos/{id}/pasos."""
    actual = buscar(conexion, contenido_id)
    if actual["pasos"]:
        en = "1 paso" if actual["pasos"] == 1 else f"{actual['pasos']} pasos"
        raise error(
            status.HTTP_409_CONFLICT,
            f"No se puede borrar: se usa en {en}. Quítalo de ellos antes.",
        )
    conexion.execute("DELETE FROM contenido WHERE id = %s", (contenido_id,))
    conexion.commit()
    if actual["ruta_bucket"]:
        almacenamiento.borrar(actual["ruta_bucket"])


# HEAD responde lo mismo sin el fichero: la webapp lo usa antes de abrirlo.
@router.head("/{contenido_id}/fichero", include_in_schema=False)
@router.get("/{contenido_id}/fichero")
def descargar_fichero(contenido_id: int, conexion: Conexion) -> FileResponse:
    actual = buscar(conexion, contenido_id)
    if not actual["ruta_bucket"]:
        raise error(
            status.HTTP_404_NOT_FOUND, "Este contenido es un enlace y no tiene fichero."
        )
    try:
        ruta = almacenamiento.abrir(actual["ruta_bucket"])
    except (FileNotFoundError, ValueError):
        raise error(status.HTTP_404_NOT_FOUND, "No se encuentra el fichero.") from None
    extension = ruta.suffix.lstrip(".")
    return FileResponse(
        ruta,
        media_type=actual["tipo_mime"],
        filename=f"{actual['titulo']}.{extension}",
        # inline: el navegador lo muestra (vídeo, PDF, imagen) en vez de descargarlo.
        content_disposition_type=(
            "attachment" if extension in SE_DESCARGAN else "inline"
        ),
    )
