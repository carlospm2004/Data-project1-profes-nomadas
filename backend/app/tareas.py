"""Seguimiento de las tareas del recorrido de una clienta."""

from datetime import date, datetime
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.db import obtener_conexion

router = APIRouter(tags=["tareas"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]

# A qué estados puede pasar una tarea desde cada estado.
# Omitir y deshacer serán solo del admin: se comprobará cuando haya login.
CAMBIOS_PERMITIDOS = {
    "pendiente": ["en_curso", "omitida"],
    "en_curso": ["hecha", "omitida", "pendiente"],
    "hecha": ["en_curso", "pendiente"],
    "omitida": ["pendiente"],
}


class CambioTarea(BaseModel):
    estado: Literal["pendiente", "en_curso", "hecha", "omitida"]
    # Día real en que empezó o terminó la tarea; si no llega, es hoy.
    fecha: date | None = None


class TareaAfectada(BaseModel):
    id: int
    nombre: str
    estado: str


class TareaActualizada(BaseModel):
    id: int
    estado: str
    fecha_inicio: date | None
    fecha_fin: date | None
    fecha_registro: datetime | None
    # Al deshacer un paso bloqueante: las tareas posteriores ya empezadas o hechas.
    posteriores_afectadas: list[TareaAfectada]


def leer_recorrido(conexion: psycopg.Connection, asignacion_id: int) -> list[dict]:
    """Las tareas de una asignación, en el orden del recorrido.

    Si se ha quitado una fase del perfil, sus tareas no salen: ni frenan ni se frenan.
    """
    return conexion.execute(
        """
        SELECT t.id, t.estado, p.nombre, p.orden, p.bloqueante,
               p.fase_id, f.nombre AS fase, pf.orden AS orden_fase
        FROM tarea_cliente t
        JOIN asignacion a ON a.id = t.asignacion_id
        JOIN paso p ON p.id = t.paso_id
        JOIN fase f ON f.id = p.fase_id
        JOIN perfil_fase pf ON pf.perfil_id = a.perfil_id AND pf.fase_id = f.id
        WHERE a.id = %s
        ORDER BY pf.orden, f.id, p.orden
        """,
        (asignacion_id,),
    ).fetchall()


def va_despues(tarea: dict, otra: dict) -> bool:
    """Si la tarea va después de la otra en el recorrido.

    Va después si está más adelante en la misma fase o en una fase posterior.
    Las fases con el mismo orden van en paralelo: ninguna va después de la otra.
    """
    if tarea["fase_id"] == otra["fase_id"]:
        return tarea["orden"] > otra["orden"]
    return tarea["orden_fase"] > otra["orden_fase"]


def buscar_bloqueante(recorrido: list[dict], tarea_id: int) -> dict | None:
    """El primer paso bloqueante sin terminar que frena la tarea, si lo hay."""
    for tarea in recorrido:
        if tarea["id"] == tarea_id:
            for otra in recorrido:
                sin_terminar = otra["estado"] not in ("hecha", "omitida")
                if otra["bloqueante"] and sin_terminar and va_despues(tarea, otra):
                    return otra
    return None


def buscar_afectadas(recorrido: list[dict], tarea_id: int) -> list[dict]:
    """Las tareas empezadas o hechas que van después de un paso bloqueante."""
    for tarea in recorrido:
        if tarea["id"] == tarea_id and tarea["bloqueante"]:
            return [
                otra
                for otra in recorrido
                if otra["estado"] in ("en_curso", "hecha") and va_despues(otra, tarea)
            ]
    return []


@router.patch("/api/tareas/{tarea_id}")
def cambiar_tarea(
    tarea_id: int, datos: CambioTarea, conexion: Conexion
) -> TareaActualizada:
    with conexion.transaction():
        # El bloqueo reserva la tarea y su asignación: nadie puede cambiar la tarea
        # ni cerrar el recorrido hasta que terminemos.
        tarea = conexion.execute(
            """
            SELECT t.estado, t.fecha_inicio, t.asignacion_id,
                   a.fecha_fin AS recorrido_cerrado,
                   current_date AS hoy, now() AS ahora
            FROM tarea_cliente t
            JOIN asignacion a ON a.id = t.asignacion_id
            WHERE t.id = %s
            FOR UPDATE
            """,
            (tarea_id,),
        ).fetchone()
        if not tarea:
            raise HTTPException(404, "No se encontró la tarea.")
        if tarea["recorrido_cerrado"]:
            raise HTTPException(
                409, "El recorrido está cerrado y no se puede modificar."
            )

        actual, nuevo = tarea["estado"], datos.estado
        if nuevo == actual:
            raise HTTPException(409, f"La tarea ya está {actual.replace('_', ' ')}.")
        if actual == "pendiente" and nuevo == "hecha":
            raise HTTPException(409, "Primero hay que empezar la tarea.")
        if nuevo not in CAMBIOS_PERMITIDOS[actual]:
            raise HTTPException(
                409,
                f"No se puede pasar de «{actual}» a «{nuevo}».".replace("_", " "),
            )

        empezar = actual == "pendiente" and nuevo == "en_curso"
        completar = nuevo == "hecha"
        recorrido = leer_recorrido(conexion, tarea["asignacion_id"])
        if empezar or completar:
            bloqueante = buscar_bloqueante(recorrido, tarea_id)
            if bloqueante:
                raise HTTPException(
                    409,
                    f"Antes hay que completar «{bloqueante['nombre']}» "
                    f"(fase «{bloqueante['fase']}»).",
                )

        if datos.fecha and not (empezar or completar):
            raise HTTPException(
                422, "La fecha solo se indica al empezar o al completar una tarea."
            )
        fecha = datos.fecha or tarea["hoy"]
        if fecha > tarea["hoy"]:
            raise HTTPException(422, "La fecha no puede ser futura.")

        # Al omitir o volver a pendiente, las tres fechas se quedan vacías.
        inicio = fin = registro = None
        if empezar:
            inicio = fecha
        elif completar:
            inicio, fin, registro = tarea["fecha_inicio"], fecha, tarea["ahora"]
            if inicio and fin < inicio:
                raise HTTPException(
                    422,
                    f"La fecha de fin no puede ser anterior al inicio ({inicio:%d/%m/%Y}).",
                )
        elif nuevo == "en_curso":  # Estaba hecha: se deshace solo el final.
            inicio = tarea["fecha_inicio"]

        # Deshacer un bloqueante no cambia los pasos posteriores: solo avisa de ellos.
        afectadas = []
        if actual in ("hecha", "omitida"):
            afectadas = buscar_afectadas(recorrido, tarea_id)

        actualizada = conexion.execute(
            """
            UPDATE tarea_cliente
            SET estado = %s, fecha_inicio = %s, fecha_fin = %s, fecha_registro = %s
            WHERE id = %s
            RETURNING id, estado, fecha_inicio, fecha_fin, fecha_registro
            """,
            (nuevo, inicio, fin, registro, tarea_id),
        ).fetchone()
        return TareaActualizada(**actualizada, posteriores_afectadas=afectadas)
