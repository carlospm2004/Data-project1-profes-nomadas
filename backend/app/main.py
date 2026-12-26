from typing import Annotated

import psycopg
from fastapi import Depends, FastAPI
from pydantic import BaseModel

from app import clientas, contenidos, fases, paises, perfiles
from app.db import obtener_conexion

app = FastAPI(title="API Profes Nómadas")
app.include_router(clientas.router)
app.include_router(contenidos.router)
app.include_router(paises.router)
app.include_router(fases.router)
app.include_router(perfiles.router)

Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]


class Pais(BaseModel):
    id: int
    codigo_iso: str
    nombre: str


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/paises")
def listar_paises(conexion: Conexion) -> list[Pais]:
    return conexion.execute(
        "SELECT id, codigo_iso, nombre FROM pais ORDER BY nombre"
    ).fetchall()
