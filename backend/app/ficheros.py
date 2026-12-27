"""Validación y subida de ficheros compartida por contenidos y entregas."""

import os

from fastapi import HTTPException, UploadFile

from app import almacenamiento

# Las subidas más grandes requerirán una URL firmada al integrar Cloud Storage.
MAXIMO_POR_DEFECTO = 32 * 1024 * 1024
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
NOMBRE = {"video": "vídeo", "documento": "documento", "enlace": "enlace"}
# Mismo criterio en contenidos y entregas: el navegador no puede mostrar Word.
SE_DESCARGAN = {"doc", "docx"}


def maximo_bytes() -> int:
    """Tamaño máximo de subida (variable MAXIMO_SUBIDA_MB, en megas)."""
    megas = os.getenv("MAXIMO_SUBIDA_MB")
    return int(megas) * 1024 * 1024 if megas else MAXIMO_POR_DEFECTO


def guardar_fichero(fichero: UploadFile, *, tipo: str, carpeta: str) -> dict:
    """Valida formato, tamaño y contenido no vacío; devuelve sus metadatos.

    La clave y las operaciones sobre el fichero pertenecen a almacenamiento,
    para que la futura integración con Cloud Storage siga en un solo módulo.
    """
    formatos = FORMATOS[tipo]
    if fichero.content_type not in formatos:
        permitidos = ", ".join(formatos.values())
        raise HTTPException(
            415,
            f"Formato no permitido para un {NOMBRE[tipo]}. Formatos válidos: {permitidos}.",
        )
    maximo = maximo_bytes()
    try:
        clave, tamano = almacenamiento.guardar(
            fichero.file, carpeta, formatos[fichero.content_type], maximo
        )
    except almacenamiento.FicheroDemasiadoGrande:
        raise HTTPException(
            413, f"El fichero supera el máximo de {maximo // (1024 * 1024)} MB."
        ) from None
    if tamano == 0:
        almacenamiento.borrar(clave)
        raise HTTPException(422, "El fichero está vacío.")
    return {
        "ruta_bucket": clave,
        "tipo_mime": fichero.content_type,
        "tamano_bytes": tamano,
    }
