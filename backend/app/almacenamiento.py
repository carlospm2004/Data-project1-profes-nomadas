"""Almacenamiento de los contenidos y los documentos entregados por las clientas.

De momento los ficheros se guardan en una carpeta local (un volumen de Docker).
En la base de datos solo se guarda su clave (por ejemplo,
"contenidos/3f2a….pdf"), que será la misma ruta dentro del bucket de Cloud
Storage. Cuando llegue el bucket, solo cambia este módulo.
"""

import os
import re
import uuid
from pathlib import Path
from typing import BinaryIO

# Tamaño de cada trozo al copiar un fichero, para no cargarlo entero en memoria.
TROZO = 1024 * 1024

# Una clave son carpetas y un nombre de fichero, con letras, números, "-", "_"
# y ".", como "contenidos/3f2a….pdf" o "contenidos/videos/bienvenida.mp4".
CLAVE_VALIDA = re.compile(r"^[a-z0-9_-]+(/[a-zA-Z0-9_.-]+)+$")


class FicheroDemasiadoGrande(Exception):
    """El fichero supera el tamaño máximo permitido."""


def carpeta_raiz() -> Path:
    """Carpeta donde se guardan los ficheros (variable ALMACENAMIENTO_DIR)."""
    return Path(os.getenv("ALMACENAMIENTO_DIR", "/app/ficheros"))


def ruta(clave: str) -> Path:
    """Ruta local del fichero de una clave. Rechaza claves raras o que salgan
    de la carpeta (por ejemplo, con ".."), para no leer ni borrar nada fuera."""
    raiz = carpeta_raiz().resolve()
    destino = (raiz / clave).resolve()
    if (
        not CLAVE_VALIDA.match(clave)
        or ".." in clave
        or not destino.is_relative_to(raiz)
    ):
        raise ValueError(f"Clave de fichero no válida: {clave!r}")
    return destino


def guardar(
    origen: BinaryIO, carpeta: str, extension: str, maximo_bytes: int
) -> tuple[str, int]:
    """Copia el fichero a la carpeta indicada con un nombre nuevo.

    Devuelve la clave y el tamaño en bytes. Si supera maximo_bytes, borra lo
    copiado y lanza FicheroDemasiadoGrande.
    """
    extension = extension.lower().lstrip(".")
    clave = f"{carpeta}/{uuid.uuid4().hex}" + (f".{extension}" if extension else "")
    destino = ruta(clave)
    destino.parent.mkdir(parents=True, exist_ok=True)

    tamano = 0
    try:
        with destino.open("xb") as salida:
            while trozo := origen.read(TROZO):
                tamano += len(trozo)
                if tamano > maximo_bytes:
                    raise FicheroDemasiadoGrande
                salida.write(trozo)
    except BaseException:
        destino.unlink(missing_ok=True)
        raise
    return clave, tamano


def abrir(clave: str) -> Path:
    """Ruta del fichero para servirlo. Lanza FileNotFoundError si no existe."""
    destino = ruta(clave)
    if not destino.is_file():
        raise FileNotFoundError(clave)
    return destino


def borrar(clave: str) -> None:
    """Borra el fichero. Si ya no existe, no hace nada."""
    ruta(clave).unlink(missing_ok=True)
