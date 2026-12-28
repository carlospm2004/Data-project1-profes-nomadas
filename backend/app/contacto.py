"""API de contacto: cómo escribe la profe al equipo desde el portal (#52).

El número no está en el código: se configura en WHATSAPP_NUMERO (.env en local).
"""

import logging
import os
import re

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["contacto"])

registro = logging.getLogger("uvicorn.error")

# Con prefijo internacional, como lo necesita WhatsApp: + y de 8 a 15 cifras.
NUMERO = re.compile(r"\+([1-9][0-9]{7,14})")


class Contacto(BaseModel):
    # Solo cifras, con el prefijo del país. Vacío si no hay número o está mal escrito.
    whatsapp: str | None


@router.get("/api/contacto")
def ver_contacto() -> Contacto:
    return Contacto(whatsapp=leer_whatsapp())


def leer_whatsapp() -> str | None:
    """Acepta espacios, guiones y paréntesis: «+34 600-000-000» es 34600000000."""
    configurado = re.sub(r"[\s()-]", "", os.getenv("WHATSAPP_NUMERO", ""))
    if not configurado:
        return None
    numero = NUMERO.fullmatch(configurado)
    if not numero:
        registro.warning("WHATSAPP_NUMERO no vale: tiene que ser como +34 600 000 000")
        return None
    return numero[1]
