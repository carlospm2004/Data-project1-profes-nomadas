"""Listado de clientas con su perfil activo, si lo tienen."""

from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends
from pydantic import BaseModel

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
