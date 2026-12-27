"""API de países: el resumen de cada país para la pantalla de Países.

Para cada país dice cuántas clientas lo tienen como destino (por estado),
cuántas vienen de él y qué recorridos (perfiles) llevan a él, con sus fases.
Las tablas son pais, cliente, perfil, perfil_fase, fase y paso
(ver docs/modelo-de-datos/diccionario.md).
"""

from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.db import obtener_conexion

router = APIRouter(prefix="/api/paises", tags=["paises"])

Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]


class ClientasPorEstado(BaseModel):
    activa: int
    pausada: int
    colocada: int
    baja: int


class FaseDelPerfil(BaseModel):
    id: int
    nombre: str
    orden: int  # las fases paralelas comparten número
    pasos: int


class PerfilDelPais(BaseModel):
    id: int
    nombre: str
    programa: str
    origen: str
    activo: bool
    fases: list[FaseDelPerfil]


class ResumenPais(BaseModel):
    id: int
    codigo_iso: str
    nombre: str
    clientas_destino: ClientasPorEstado  # clientas que quieren trabajar en él
    clientas_origen: int  # clientas que vienen de él
    perfiles: list[PerfilDelPais]  # recorridos que llevan a él


@router.get("/resumen")
def resumen_paises(conexion: Conexion) -> list[ResumenPais]:
    """Primero los países con más clientas de destino; después, por nombre."""
    return conexion.execute(
        """
        SELECT
            pa.id,
            pa.codigo_iso,
            pa.nombre,
            (
                SELECT json_build_object(
                    'activa', count(*) FILTER (WHERE c.estado = 'activa'),
                    'pausada', count(*) FILTER (WHERE c.estado = 'pausada'),
                    'colocada', count(*) FILTER (WHERE c.estado = 'colocada'),
                    'baja', count(*) FILTER (WHERE c.estado = 'baja')
                )
                FROM cliente AS c
                WHERE c.pais_destino_id = pa.id
            ) AS clientas_destino,
            (
                SELECT count(*) FROM cliente AS c WHERE c.pais_origen_id = pa.id
            ) AS clientas_origen,
            coalesce((
                SELECT json_agg(
                    json_build_object(
                        'id', pe.id,
                        'nombre', pe.nombre,
                        'programa', pr.nombre,
                        'origen', o.nombre,
                        'activo', pe.activo,
                        'fases', coalesce((
                            SELECT json_agg(
                                json_build_object(
                                    'id', f.id,
                                    'nombre', f.nombre,
                                    'orden', pf.orden,
                                    'pasos', (
                                        SELECT count(*) FROM paso AS p
                                        WHERE p.fase_id = f.id
                                          AND p.retirado_en IS NULL
                                    )
                                )
                                ORDER BY pf.orden, f.nombre
                            )
                            FROM perfil_fase AS pf
                            JOIN fase AS f ON f.id = pf.fase_id
                            WHERE pf.perfil_id = pe.id
                        ), '[]')
                    )
                    ORDER BY pe.nombre
                )
                FROM perfil AS pe
                JOIN programa AS pr ON pr.id = pe.programa_id
                JOIN pais AS o ON o.id = pe.pais_origen_id
                WHERE pe.pais_destino_id = pa.id
            ), '[]') AS perfiles
        FROM pais AS pa
        ORDER BY
            (SELECT count(*) FROM cliente AS c WHERE c.pais_destino_id = pa.id) DESC,
            pa.nombre
        """
    ).fetchall()
