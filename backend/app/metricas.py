"""Métricas del panel del admin. Las fórmulas están en docs/metricas.md.

Reutiliza el cálculo de progreso.py (ritmo, retrasos, avance y pausas), para que
las métricas digan lo mismo que la ficha y la lista de clientas.

Cada número lleva cuántas clientas, tareas o documentos incluye. Con menos de
MINIMO, las medianas, medias y porcentajes vienen vacíos y solo se da el recuento.
"""

from statistics import median
from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.db import obtener_conexion
from app.progreso import MINIMO_PROFES, calcular_avance, leer_plazos, leer_tareas

router = APIRouter(tags=["metricas"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]

# El mismo mínimo que el ritmo: con menos datos, un número engaña más que ayuda.
MINIMO = MINIMO_PROFES


# --- Respuesta ---


class Mediana(BaseModel):
    dias: float | None  # vacía si hay menos de MINIMO
    muestras: int


class ClientaConRetraso(BaseModel):
    cliente_id: int
    nombre: str
    tarea_id: int
    paso: str
    dias_retraso: int


class ClientaRef(BaseModel):
    cliente_id: int
    nombre: str


class Espera(BaseModel):
    """De quién depende cada paso en curso."""

    profe: int
    equipo: int
    externo: int


class Hoy(BaseModel):
    """Bloque 1: a quién atender hoy."""

    necesitan_empujon: list[ClientaRef]
    pasos_con_retraso: list[ClientaConRetraso]
    documentos_por_revisar: int
    dias_en_revisar: Mediana
    espera: Espera


class Metricas(BaseModel):
    clientas: int  # cuántas entran con los filtros
    hoy: Hoy


# --- Filtros ---


class Filtros(BaseModel):
    programa_id: int | None = None
    pais_destino_id: int | None = None
    responsable_id: int | None = None


# --- Lectura ---


def leer_clientas(conexion: psycopg.Connection, filtros: Filtros) -> list[dict]:
    """Las clientas que entran en los filtros, con su asignación activa o la última.

    Es la misma asignación que usa progreso.leer_clientas().
    """
    return conexion.execute(
        """
        SELECT DISTINCT ON (c.id)
               c.id, c.estado, c.programa_id, pais.codigo_iso AS destino, c.fecha_alta,
               coalesce(trim(cc.nombre || ' ' || coalesce(cc.apellidos, '')),
                        'Clienta ' || c.id) AS nombre,
               a.id AS asignacion_id, a.fecha_fin AS recorrido_cerrado
        FROM cliente c
        JOIN pais ON pais.id = c.pais_destino_id
        LEFT JOIN cliente_contacto cc ON cc.cliente_id = c.id
        LEFT JOIN asignacion a ON a.cliente_id = c.id
        WHERE (%(programa)s::int IS NULL OR c.programa_id = %(programa)s)
          AND (%(destino)s::int IS NULL OR c.pais_destino_id = %(destino)s)
          AND (%(responsable)s::int IS NULL OR c.responsable_id = %(responsable)s)
        ORDER BY c.id, a.fecha_fin DESC NULLS FIRST, a.id DESC
        """,
        {
            "programa": filtros.programa_id,
            "destino": filtros.pais_destino_id,
            "responsable": filtros.responsable_id,
        },
    ).fetchall()


def mediana(valores: list[float]) -> Mediana:
    dias = round(median(valores), 1) if len(valores) >= MINIMO else None
    return Mediana(dias=dias, muestras=len(valores))


# --- Bloque 1 ---


def calcular_hoy(
    conexion: psycopg.Connection, clientas: list[dict], tareas: dict[int, list[dict]]
) -> Hoy:
    plazos = leer_plazos(conexion)
    empujon, retrasos = [], []
    espera = {"profe": 0, "equipo": 0, "externo": 0}
    for clienta in clientas:
        if clienta["estado"] != "activa" or clienta["recorrido_cerrado"]:
            continue
        suyas = tareas.get(clienta["asignacion_id"], [])
        avance = calcular_avance(clienta, suyas, plazos)
        if avance.ritmo and avance.ritmo.resultado == "empujon":
            empujon.append(
                ClientaRef(cliente_id=clienta["id"], nombre=clienta["nombre"])
            )
        # Si el último documento está por revisar, la clienta ya entregó: no es un
        # retraso suyo y la espera es del equipo (como en progreso.buscar_avisos).
        por_revisar = {t["id"] for t in suyas if t["documento"] == "pendiente"}
        for paso in avance.pasos_en_curso:
            if paso.dias_retraso and paso.tarea_id not in por_revisar:
                retrasos.append(
                    ClientaConRetraso(
                        cliente_id=clienta["id"],
                        nombre=clienta["nombre"],
                        tarea_id=paso.tarea_id,
                        paso=paso.nombre,
                        dias_retraso=paso.dias_retraso,
                    )
                )
            espera["equipo" if paso.tarea_id in por_revisar else paso.depende_de] += 1

    ids = [c["id"] for c in clientas]
    documentos = conexion.execute(
        """
        SELECT count(*) FILTER (WHERE estado = 'pendiente') AS por_revisar,
               coalesce(
                   array_agg(extract(epoch FROM revisado_en - subido_en) / 86400)
                       FILTER (WHERE revisado_en IS NOT NULL),
                   '{}'
               ) AS dias
        FROM documento
        WHERE cliente_id = ANY(%s)
        """,
        (ids,),
    ).fetchone()
    return Hoy(
        necesitan_empujon=empujon,
        pasos_con_retraso=sorted(retrasos, key=lambda r: (-r.dias_retraso, r.nombre)),
        documentos_por_revisar=documentos["por_revisar"],
        dias_en_revisar=mediana([float(d) for d in documentos["dias"]]),
        espera=Espera(**espera),
    )


# --- Endpoint ---


@router.get("/api/metricas")
def ver_metricas(conexion: Conexion, filtros: Annotated[Filtros, Query()]) -> Metricas:
    clientas = leer_clientas(conexion, filtros)
    abiertas = [c["asignacion_id"] for c in clientas if c["asignacion_id"]]
    tareas = leer_tareas(conexion, abiertas)
    return Metricas(
        clientas=len(clientas), hoy=calcular_hoy(conexion, clientas, tareas)
    )
