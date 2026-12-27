"""Listado de clientas y asignación de recorridos."""

from datetime import date
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.db import obtener_conexion
from app.progreso import Avance, calcular_avances
from app.tareas import recolocar_recorrido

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
    avance: Avance


@router.get("/api/clientas")
def listar_clientas(conexion: Conexion) -> list[Clienta]:
    filas = conexion.execute(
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
    avances = calcular_avances(conexion)
    return [Clienta(**fila, avance=avances[fila["id"]]) for fila in filas]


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
        # El primer paso queda en curso desde el inicio del recorrido.
        recolocar_recorrido(conexion, asignacion["id"])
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


class Tarea(BaseModel):
    id: int
    nombre: str
    estado: Literal["pendiente", "en_curso", "hecha", "omitida"]
    fecha_inicio: date | None
    fecha_fin: date | None
    dias_en_curso: int | None


class FaseRecorrido(BaseModel):
    id: int
    nombre: str
    # Las fases paralelas comparten número. Vacío si el perfil ya no la lleva.
    orden: int | None
    tareas: list[Tarea]


class Recorrido(BaseModel):
    nombre: str | None
    apellidos: str | None
    programa: str
    origen: str
    destino: str
    perfil: str | None
    fecha_inicio: date | None
    fecha_fin: date | None
    fases: list[FaseRecorrido]


@router.get("/api/clientas/{cliente_id}/recorrido")
def ver_recorrido(cliente_id: int, conexion: Conexion) -> Recorrido:
    ficha = conexion.execute(
        """
        SELECT cc.nombre, cc.apellidos, pr.nombre AS programa,
               po.nombre AS origen, pd.nombre AS destino,
               pf.nombre AS perfil, a.fecha_inicio,
               a.fecha_fin, a.id AS asignacion_id, a.perfil_id
        FROM cliente c
        JOIN programa pr ON pr.id = c.programa_id
        JOIN pais po ON po.id = c.pais_origen_id
        JOIN pais pd ON pd.id = c.pais_destino_id
        LEFT JOIN cliente_contacto cc ON cc.cliente_id = c.id
        LEFT JOIN asignacion a ON a.cliente_id = c.id
        LEFT JOIN perfil pf ON pf.id = a.perfil_id
        WHERE c.id = %s
        ORDER BY a.fecha_fin DESC NULLS FIRST, a.id DESC
        LIMIT 1
        """,
        (cliente_id,),
    ).fetchone()
    if not ficha:
        raise HTTPException(404, "No se encontró la clienta.")

    # Las tareas asignadas se conservan aunque el perfil cambie de fases.
    filas = conexion.execute(
        """
        SELECT f.id AS fase_id, f.nombre AS fase, pf.orden, t.id, p.nombre, t.estado,
               t.fecha_inicio, t.fecha_fin,
               CASE WHEN t.estado = 'en_curso' AND t.fecha_inicio IS NOT NULL
                    THEN coalesce(%s::date, current_date) - t.fecha_inicio
               END AS dias_en_curso
        FROM tarea_cliente t
        JOIN paso p ON p.id = t.paso_id
        JOIN fase f ON f.id = p.fase_id
        LEFT JOIN perfil_fase pf ON pf.fase_id = f.id AND pf.perfil_id = %s
        WHERE t.asignacion_id = %s
        ORDER BY pf.orden, f.id, p.orden
        """,
        (ficha["fecha_fin"], ficha["perfil_id"], ficha["asignacion_id"]),
    ).fetchall()
    fases: list[FaseRecorrido] = []
    for fila in filas:
        if not fases or fases[-1].id != fila["fase_id"]:
            fases.append(
                FaseRecorrido(
                    id=fila["fase_id"],
                    nombre=fila["fase"],
                    orden=fila["orden"],
                    tareas=[],
                )
            )
        fases[-1].tareas.append(Tarea(**fila))
    return Recorrido(**ficha, fases=fases)
