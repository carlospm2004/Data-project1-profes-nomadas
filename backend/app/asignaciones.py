"""Quitar el perfil de una clienta, si se le asignó por error.

Si no tiene pasos hechos ni omitidos ni ha entregado documentos, el recorrido se borra
y no cuenta en las métricas. Si tiene algo, se cierra y se conserva.
"""

from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.db import obtener_conexion
from app.estados import cerrar_recorrido, reservar_clienta
from app.fichas import Ficha, leer_ficha

router = APIRouter(tags=["clientas"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]


class PerfilAQuitar(BaseModel):
    """Lo que ha visto quien lo quita. Si ha cambiado desde entonces, no se quita."""

    asignacion_id: int = Field(gt=0)
    pasos_hechos: int = Field(ge=0)
    pasos_omitidos: int = Field(ge=0)
    documentos: int = Field(ge=0)


class PerfilActivo(PerfilAQuitar):
    perfil: str
    # Los que están en la cola de revisión. Con el recorrido cerrado no se pueden revisar.
    documentos_pendientes: int


def leer_perfil_activo(
    conexion: psycopg.Connection, cliente_id: int
) -> PerfilActivo | None:
    fila = conexion.execute(
        """
        SELECT a.id AS asignacion_id, p.nombre AS perfil,
               (SELECT count(*) FROM tarea_cliente t
                WHERE t.asignacion_id = a.id AND t.estado = 'hecha') AS pasos_hechos,
               (SELECT count(*) FROM tarea_cliente t
                WHERE t.asignacion_id = a.id AND t.estado = 'omitida') AS pasos_omitidos,
               count(d.id) AS documentos,
               count(d.id) FILTER (
                   WHERE d.estado = 'pendiente' AND paso.tipo = 'subir'
                     AND t.estado IN ('pendiente', 'en_curso')
               ) AS documentos_pendientes
        FROM asignacion a
        JOIN perfil p ON p.id = a.perfil_id
        LEFT JOIN tarea_cliente t ON t.asignacion_id = a.id
        LEFT JOIN paso ON paso.id = t.paso_id
        LEFT JOIN documento d ON d.tarea_cliente_id = t.id
        WHERE a.cliente_id = %s AND a.fecha_fin IS NULL
        GROUP BY a.id, p.nombre
        """,
        (cliente_id,),
    ).fetchone()
    return PerfilActivo(**fila) if fila else None


@router.get("/api/clientas/{cliente_id}/perfil")
def ver_perfil_activo(cliente_id: int, conexion: Conexion) -> PerfilActivo:
    perfil = leer_perfil_activo(conexion, cliente_id)
    if not perfil:
        raise HTTPException(404, "La clienta no tiene un perfil asignado.")
    return perfil


@router.post("/api/clientas/{cliente_id}/perfil/quitar")
def quitar_perfil(cliente_id: int, datos: PerfilAQuitar, conexion: Conexion) -> Ficha:
    with conexion.transaction():
        clienta = reservar_clienta(conexion, cliente_id)
        # Marcar un paso o entregar un documento también reserva la asignación: lo
        # que se lea a partir de aquí ya no cambia.
        conexion.execute(
            "SELECT id FROM asignacion"
            " WHERE cliente_id = %s AND fecha_fin IS NULL FOR UPDATE",
            (cliente_id,),
        )
        actual = leer_perfil_activo(conexion, cliente_id)
        if not actual:
            raise HTTPException(409, "La clienta no tiene un perfil asignado.")
        if any(getattr(actual, campo) != visto for campo, visto in datos):
            raise HTTPException(
                409,
                "Su recorrido ha cambiado. Cierra la ventana y vuelve a intentarlo.",
            )
        if actual.pasos_hechos or actual.pasos_omitidos or actual.documentos:
            cerrar_recorrido(conexion, cliente_id, clienta["hoy"])
        else:
            # Sus tareas se borran con ella.
            conexion.execute(
                "DELETE FROM asignacion WHERE id = %s", (actual.asignacion_id,)
            )
        return leer_ficha(conexion, cliente_id)
