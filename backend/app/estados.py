"""Estado de una clienta: activa, pausada, colocada o de baja.

cliente.estado dice cómo está hoy; cambio_estado guarda cada cambio con su fecha
real. Se escriben siempre en la misma transacción, para que no se contradigan.
La baja borra sus datos personales y es definitiva.
"""

import logging
from datetime import date
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app import almacenamiento
from app.db import obtener_conexion
from app.fichas import Ficha, leer_ficha

router = APIRouter(tags=["clientas"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]

registro = logging.getLogger(__name__)

# A qué estado se puede pasar desde cada uno. La baja va aparte: borra datos.
CAMBIOS_PERMITIDOS = {
    "activa": ["pausada", "colocada"],
    "pausada": ["activa", "colocada"],
    "colocada": ["activa"],
}


class CambioEstado(BaseModel):
    estado: Literal["activa", "pausada", "colocada"]
    # El día real del cambio; si no llega, es hoy.
    # Con el estado que ya tiene, corrige la fecha de ese cambio.
    fecha: date | None = None


class CambioADeshacer(BaseModel):
    # El estado que se quiere quitar. Con un doble clic, el segundo ya no coincide
    # y no se deshacen dos cambios.
    estado: Literal["activa", "pausada", "colocada"]


class Baja(BaseModel):
    fecha: date | None = None  # el día real; si no llega, es hoy


def reservar_clienta(conexion: psycopg.Connection, cliente_id: int) -> dict:
    """La clienta y sus cambios de estado, del último al primero.

    La reserva hasta el final de la transacción: nadie puede editarla, asignarle un
    perfil ni cambiarle el estado a la vez.

    NO KEY UPDATE y no UPDATE: entregar un documento reserva primero la asignación y
    luego necesita leer la clienta. Con UPDATE, las dos operaciones podrían quedarse
    esperándose la una a la otra.
    """
    clienta = conexion.execute(
        "SELECT id, estado, usuario_id, fecha_alta, current_date AS hoy"
        " FROM cliente WHERE id = %s FOR NO KEY UPDATE",
        (cliente_id,),
    ).fetchone()
    if not clienta:
        raise HTTPException(404, "No se encontró la clienta.")
    if clienta["estado"] == "baja":
        raise HTTPException(409, "La clienta está de baja, y la baja es definitiva.")
    cambios = conexion.execute(
        "SELECT id, estado, fecha FROM cambio_estado WHERE cliente_id = %s"
        " ORDER BY fecha DESC, id DESC",
        (cliente_id,),
    ).fetchall()
    return {**clienta, "cambios": cambios}


def comprobar_fecha(clienta: dict, fecha: date, anterior: dict | None) -> None:
    """Ni futura ni anterior al cambio de estado anterior."""
    if fecha > clienta["hoy"]:
        raise HTTPException(422, "La fecha no puede ser futura.")
    if anterior and fecha < anterior["fecha"]:
        raise HTTPException(
            422,
            f"La fecha no puede ser anterior al {anterior['fecha']:%d/%m/%Y}, "
            f"cuando pasó a «{anterior['estado']}».",
        )


def cerrar_recorrido(
    conexion: psycopg.Connection, cliente_id: int, fecha: date
) -> None:
    """Cierra su asignación, si tiene una abierta. Sus tareas se quedan como están."""
    abierta = conexion.execute(
        "SELECT id, fecha_inicio FROM asignacion"
        " WHERE cliente_id = %s AND fecha_fin IS NULL FOR UPDATE",
        (cliente_id,),
    ).fetchone()
    if not abierta:
        return
    if fecha < abierta["fecha_inicio"]:
        raise HTTPException(
            422,
            f"La fecha no puede ser anterior al {abierta['fecha_inicio']:%d/%m/%Y}, "
            "cuando empezó su recorrido.",
        )
    conexion.execute(
        "UPDATE asignacion SET fecha_fin = %s WHERE id = %s", (fecha, abierta["id"])
    )


def reabrir_recorrido(
    conexion: psycopg.Connection, cliente_id: int, cerrado: date
) -> None:
    """Reabre el que se cerró ese día, al colocarla. Si no tenía, no hace nada.

    Ese día también se le pudo quitar un perfil. Si después cambió de programa o de
    países, aquel ya no le vale y no se reabre.
    """
    conexion.execute(
        """
        UPDATE asignacion SET fecha_fin = NULL
        WHERE id = (
            SELECT a.id FROM asignacion a
            JOIN cliente c ON c.id = a.cliente_id
            JOIN perfil p ON p.id = a.perfil_id
                AND p.programa_id = c.programa_id
                AND p.pais_origen_id = c.pais_origen_id
                AND p.pais_destino_id = c.pais_destino_id
            WHERE a.cliente_id = %s AND a.fecha_fin = %s
            ORDER BY a.id DESC LIMIT 1
        )
        """,
        (cliente_id, cerrado),
    )


def guardar_cambio(
    conexion: psycopg.Connection, cliente_id: int, estado: str, fecha: date
) -> None:
    conexion.execute(
        "UPDATE cliente SET estado = %s WHERE id = %s", (estado, cliente_id)
    )
    conexion.execute(
        "INSERT INTO cambio_estado (cliente_id, estado, fecha) VALUES (%s, %s, %s)",
        (cliente_id, estado, fecha),
    )


def corregir_fecha(conexion: psycopg.Connection, clienta: dict, fecha: date) -> None:
    """Cambia la fecha del último cambio, sin añadir otro."""
    if len(clienta["cambios"]) < 2:
        raise HTTPException(
            409,
            "Está activa desde que se dio de alta: corrige la fecha de alta en su ficha.",
        )
    ultimo, anterior = clienta["cambios"][:2]
    comprobar_fecha(clienta, fecha, anterior)
    if ultimo["estado"] == "colocada":
        # Su recorrido se cerró ese día, así que se mueve con él.
        reabrir_recorrido(conexion, clienta["id"], ultimo["fecha"])
        cerrar_recorrido(conexion, clienta["id"], fecha)
    conexion.execute(
        "UPDATE cambio_estado SET fecha = %s WHERE id = %s", (fecha, ultimo["id"])
    )


@router.patch("/api/clientas/{cliente_id}/estado")
def cambiar_estado(cliente_id: int, datos: CambioEstado, conexion: Conexion) -> Ficha:
    with conexion.transaction():
        clienta = reservar_clienta(conexion, cliente_id)
        actual, nuevo = clienta["estado"], datos.estado
        if nuevo == actual:
            if datos.fecha is None:
                raise HTTPException(409, f"La clienta ya está {actual}.")
            corregir_fecha(conexion, clienta, datos.fecha)
            return leer_ficha(conexion, cliente_id)
        if nuevo not in CAMBIOS_PERMITIDOS[actual]:
            raise HTTPException(409, f"No se puede pasar de «{actual}» a «{nuevo}».")

        fecha = datos.fecha or clienta["hoy"]
        ultimo = clienta["cambios"][0] if clienta["cambios"] else None
        comprobar_fecha(clienta, fecha, ultimo)
        if nuevo == "colocada":
            cerrar_recorrido(conexion, cliente_id, fecha)
        elif actual == "colocada" and ultimo:
            # Sigue donde lo dejó.
            reabrir_recorrido(conexion, cliente_id, ultimo["fecha"])
        guardar_cambio(conexion, cliente_id, nuevo, fecha)
        return leer_ficha(conexion, cliente_id)


def comprobar_sin_perfil_nuevo(
    conexion: psycopg.Connection, cliente_id: int, colocada: date
) -> None:
    """Al volver a colocada se cierra su recorrido ese día: no puede ser uno posterior."""
    nuevo = conexion.execute(
        "SELECT 1 FROM asignacion"
        " WHERE cliente_id = %s AND fecha_fin IS NULL AND fecha_inicio > %s",
        (cliente_id, colocada),
    ).fetchone()
    if nuevo:
        raise HTTPException(
            409,
            "No se puede deshacer: tiene un perfil asignado después de colocarla.",
        )


@router.post("/api/clientas/{cliente_id}/estado/deshacer")
def deshacer_cambio(
    cliente_id: int, datos: CambioADeshacer, conexion: Conexion
) -> Ficha:
    """Quita el último cambio, como si no se hubiera apuntado, y vuelve al anterior.

    Es para errores: si el cambio pasó de verdad, se apunta otro. Una baja no se
    deshace, porque sus datos ya no están.
    """
    with conexion.transaction():
        clienta = reservar_clienta(conexion, cliente_id)
        if clienta["estado"] != datos.estado:
            raise HTTPException(
                409, f"La clienta no está {datos.estado}, está {clienta['estado']}."
            )
        if len(clienta["cambios"]) < 2:
            raise HTTPException(409, "No tiene ningún cambio de estado que deshacer.")
        ultimo, anterior = clienta["cambios"][:2]
        if ultimo["estado"] == "colocada":
            reabrir_recorrido(conexion, cliente_id, ultimo["fecha"])
        elif anterior["estado"] == "colocada":
            comprobar_sin_perfil_nuevo(conexion, cliente_id, anterior["fecha"])
            cerrar_recorrido(conexion, cliente_id, anterior["fecha"])
        conexion.execute("DELETE FROM cambio_estado WHERE id = %s", (ultimo["id"],))
        conexion.execute(
            "UPDATE cliente SET estado = %s WHERE id = %s",
            (anterior["estado"], cliente_id),
        )
        return leer_ficha(conexion, cliente_id)


def borrar_datos_personales(conexion: psycopg.Connection, clienta: dict) -> list[str]:
    """Borra de la base de datos lo que la identifica y devuelve las claves de sus
    ficheros. Se quedan su recorrido y sus cambios de estado, sin nombre."""
    documentos = conexion.execute(
        "DELETE FROM documento WHERE cliente_id = %s RETURNING ruta_bucket",
        (clienta["id"],),
    ).fetchall()
    conexion.execute(
        "DELETE FROM cliente_contacto WHERE cliente_id = %s", (clienta["id"],)
    )
    # objetivo y titulacion son textos libres: pueden llevar datos personales.
    conexion.execute(
        "UPDATE cliente SET usuario_id = NULL, crm_id = NULL, objetivo = NULL,"
        " titulacion = NULL WHERE id = %s",
        (clienta["id"],),
    )
    conexion.execute(
        "DELETE FROM usuario WHERE id = %s AND rol = 'clienta'",
        (clienta["usuario_id"],),
    )
    return [d["ruta_bucket"] for d in documentos]


@router.post("/api/clientas/{cliente_id}/baja")
def dar_de_baja(
    cliente_id: int, conexion: Conexion, datos: Baja | None = None
) -> Ficha:
    """Borra sus datos personales y sus ficheros. No se puede deshacer.

    Los ficheros se borran lo último, justo antes de confirmar. Si alguno falla, la
    base de datos se queda como estaba, con las rutas de todos, y se puede repetir:
    borrar un fichero que ya no está no da error.
    """
    with conexion.transaction():
        clienta = reservar_clienta(conexion, cliente_id)
        fecha = (datos and datos.fecha) or clienta["hoy"]
        ultimo = clienta["cambios"][0] if clienta["cambios"] else None
        comprobar_fecha(clienta, fecha, ultimo)
        cerrar_recorrido(conexion, cliente_id, fecha)
        guardar_cambio(conexion, cliente_id, "baja", fecha)
        claves = borrar_datos_personales(conexion, clienta)
        ficha = leer_ficha(conexion, cliente_id)
        try:
            for clave in claves:
                almacenamiento.borrar(clave)
        except (OSError, ValueError) as fallo:
            # Sin la ruta ni el nombre del fichero, que pueden ser datos personales.
            registro.error(
                "Baja de la clienta %s: no se ha podido borrar un fichero (%s)",
                cliente_id,
                type(fallo).__name__,
            )
            raise HTTPException(
                500,
                "No se han podido borrar todos sus ficheros, así que la baja no se ha "
                "completado. Vuelve a intentarlo.",
            ) from None
    return ficha
