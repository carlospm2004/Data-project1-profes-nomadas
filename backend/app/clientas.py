"""Listado de clientas y asignación de recorridos."""

from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.db import obtener_conexion

router = APIRouter(tags=["clientas"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]


class Clienta(BaseModel):
    id: int
    nombre: str | None
    apellidos: str | None
    estado: str
    programa: str
    destino: str
    perfil: str | None


@router.get("/api/clientas")
def listar_clientas(conexion: Conexion) -> list[Clienta]:
    return conexion.execute(
        """
        SELECT c.id, cc.nombre, cc.apellidos, c.estado,
               p.nombre AS programa, pd.nombre AS destino, pf.nombre AS perfil
        FROM cliente AS c
        LEFT JOIN cliente_contacto AS cc ON cc.cliente_id = c.id
        JOIN programa AS p ON p.id = c.programa_id
        JOIN pais AS pd ON pd.id = c.pais_destino_id
        LEFT JOIN asignacion AS a ON a.cliente_id = c.id AND a.fecha_fin IS NULL
        LEFT JOIN perfil AS pf ON pf.id = a.perfil_id
        ORDER BY c.id
        """
    ).fetchall()


class AsignacionNueva(BaseModel):
    perfil_id: int = Field(gt=0)


class AsignacionCreada(BaseModel):
    asignacion_id: int
    tareas_generadas: int


@router.post(
    "/api/clientas/{cliente_id}/asignaciones", status_code=status.HTTP_201_CREATED
)
def asignar_perfil(
    cliente_id: int, datos: AsignacionNueva, conexion: Conexion
) -> AsignacionCreada:
    with conexion.transaction():
        clienta = conexion.execute(
            "SELECT programa_id, pais_origen_id, pais_destino_id FROM cliente WHERE id = %s FOR SHARE",
            (cliente_id,),
        ).fetchone()
        if not clienta:
            raise HTTPException(404, "No se encontró la clienta.")
        perfil = conexion.execute(
            "SELECT activo, programa_id, pais_origen_id, pais_destino_id FROM perfil WHERE id = %s FOR SHARE",
            (datos.perfil_id,),
        ).fetchone()
        if not perfil:
            raise HTTPException(404, "No se encontró el perfil.")
        if not perfil["activo"]:
            raise HTTPException(409, "El perfil está desactivado.")
        if any(clienta[campo] != perfil[campo] for campo in clienta):
            raise HTTPException(
                409, "El programa, el origen o el destino no coinciden."
            )

        # El índice único evita duplicados incluso con dos peticiones simultáneas.
        asignacion = conexion.execute(
            """
            INSERT INTO asignacion (cliente_id, perfil_id) VALUES (%s, %s)
            ON CONFLICT (cliente_id) WHERE fecha_fin IS NULL DO NOTHING
            RETURNING id
            """,
            (cliente_id, datos.perfil_id),
        ).fetchone()
        if not asignacion:
            raise HTTPException(409, "La clienta ya tiene un perfil activo.")

        tareas = conexion.execute(
            """
            INSERT INTO tarea_cliente (asignacion_id, paso_id)
            SELECT %s, p.id FROM perfil_fase pf
            JOIN paso p ON p.fase_id = pf.fase_id
            WHERE pf.perfil_id = %s
            """,
            (asignacion["id"], datos.perfil_id),
        ).rowcount
        if not tareas:
            raise HTTPException(409, "El perfil todavía no tiene pasos.")
        return AsignacionCreada(asignacion_id=asignacion["id"], tareas_generadas=tareas)


class PerfilDisponible(BaseModel):
    id: int
    nombre: str
    pasos: int


@router.get("/api/clientas/{cliente_id}/perfiles")
def perfiles_disponibles(cliente_id: int, conexion: Conexion) -> list[PerfilDisponible]:
    return conexion.execute(
        """
        SELECT p.id, p.nombre, count(*) AS pasos
        FROM cliente c
        JOIN perfil p USING (programa_id, pais_origen_id, pais_destino_id)
        JOIN perfil_fase pf ON pf.perfil_id = p.id
        JOIN paso ON paso.fase_id = pf.fase_id
        WHERE c.id = %s AND p.activo
        GROUP BY p.id
        ORDER BY p.nombre
        """,
        (cliente_id,),
    ).fetchall()
