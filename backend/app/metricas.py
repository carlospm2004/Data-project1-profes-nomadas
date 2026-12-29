"""Métricas del panel del admin. Las fórmulas están en docs/metricas.md.

Reutiliza el cálculo de progreso.py (ritmo, retrasos, avance y pausas), para que
las métricas digan lo mismo que la ficha y la lista de clientas.

Cada número lleva cuántas clientas, tareas o documentos incluye. Con menos de
MINIMO, las medianas, medias y porcentajes vienen vacíos y solo se da el recuento.
"""

from collections import Counter, defaultdict
from math import ceil, floor
from statistics import mean, median
from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.db import obtener_conexion
from app.pausas import contar_dias_activa, leer_paradas
from app.progreso import (
    MINIMO_PROFES,
    buscar_fase_actual,
    calcular_avance,
    leer_plazos,
    leer_tareas,
)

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


class PorEstado(BaseModel):
    activa: int
    pausada: int
    colocada: int
    baja: int


class PorRitmo(BaseModel):
    """De las activas con recorrido abierto. Las «sin-datos» no entran en el reparto."""

    bien: int
    lento: int
    empujon: int
    con_datos: int  # bien + lento + empujon
    sin_datos: int


class ClientasEnFase(BaseModel):
    fase_id: int
    fase: str
    clientas: int


class AvanceMedio(BaseModel):
    """Media de lo hecho, en %, con cuántos recorridos incluye."""

    id: int
    nombre: str
    porcentaje: float | None  # vacío si hay menos de MINIMO recorridos
    clientas: int


class Atasco(BaseModel):
    paso_id: int  # el paso original: sus versiones anteriores cuentan con él
    paso: str
    fase: str  # hay pasos de fases distintas que se llaman igual
    en_curso: int
    con_retraso: int


class TiempoPorPaso(BaseModel):
    paso_id: int
    paso: str
    fase: str
    dias_esperados: int | None
    # Vacíos si hay menos de MINIMO tareas hechas.
    mediana: float | None
    p75: float | None
    p90: float | None
    muestras: int


class Proceso(BaseModel):
    """Bloque 2: cómo va el proceso."""

    por_estado: PorEstado
    por_ritmo: PorRitmo
    por_fase: list[ClientasEnFase]
    sin_perfil: int
    avance_por_perfil: list[AvanceMedio]
    avance_por_fase: list[AvanceMedio]
    atascos: list[Atasco]
    tiempo_por_paso: list[TiempoPorPaso]


class Colocadas(BaseModel):
    """De las que empezaron hace al menos `meses`, cuántas se colocaron antes."""

    meses: int
    clientas: int
    colocadas: int
    porcentaje: float | None  # vacío si hay menos de MINIMO clientas


class ComoTerminan(BaseModel):
    """De las colocadas y las de baja. Una colocada que luego pide la baja termina."""

    clientas: int
    terminan: int
    abandonan: int
    porcentaje_terminan: float | None
    porcentaje_abandonan: float | None


class PasoDeAbandono(BaseModel):
    paso_id: int
    paso: str
    fase: str
    clientas: int


class Abandonos(BaseModel):
    """Las que pasan a baja sin haber estado nunca colocadas."""

    dias_hasta_la_baja: Mediana  # días activa desde el alta
    pasos: list[PasoDeAbandono]  # el que tenían en curso al darse de baja


class Resultados(BaseModel):
    """Bloque 3: resultados."""

    colocadas: list[Colocadas]
    como_terminan: ComoTerminan
    abandonos: Abandonos
    dias_hasta_colocarse: Mediana  # días activa desde la primera asignación


class Metricas(BaseModel):
    clientas: int  # cuántas entran con los filtros
    hoy: Hoy
    proceso: Proceso
    resultados: Resultados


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
               a.id AS asignacion_id, a.fecha_fin AS recorrido_cerrado,
               a.perfil_id, perfil.nombre AS perfil
        FROM cliente c
        JOIN pais ON pais.id = c.pais_destino_id
        LEFT JOIN cliente_contacto cc ON cc.cliente_id = c.id
        LEFT JOIN asignacion a ON a.cliente_id = c.id
        LEFT JOIN perfil ON perfil.id = a.perfil_id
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


def percentil(valores: list[float], q: float) -> float:
    """Con interpolación lineal, como percentile_cont de PostgreSQL."""
    ordenados = sorted(valores)
    posicion = (len(ordenados) - 1) * q
    abajo, arriba = floor(posicion), ceil(posicion)
    peso = posicion - abajo
    return round(ordenados[abajo] * (1 - peso) + ordenados[arriba] * peso, 1)


def en_marcha(clienta: dict) -> bool:
    """Activa o en pausa, con su recorrido abierto."""
    return (
        clienta["estado"] in ("activa", "pausada")
        and clienta["asignacion_id"] is not None
        and clienta["recorrido_cerrado"] is None
    )


def proporcion(tareas: list[dict]) -> float | None:
    """Lo hecho entre lo que cuenta: los omitidos no cuentan, ni arriba ni abajo."""
    cuentan = [t for t in tareas if t["estado"] != "omitida"]
    if not cuentan:
        return None
    return sum(t["estado"] == "hecha" for t in cuentan) / len(cuentan)


def media_avance(grupos: dict[tuple[int, str], list[float]]) -> list[AvanceMedio]:
    return sorted(
        (
            AvanceMedio(
                id=id_,
                nombre=nombre,
                porcentaje=round(mean(valores) * 100, 1)
                if len(valores) >= MINIMO
                else None,
                clientas=len(valores),
            )
            for (id_, nombre), valores in grupos.items()
        ),
        key=lambda a: a.nombre,
    )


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
        for paso in avance.pasos_en_curso:
            if paso.dias_retraso and not paso.por_revisar:
                retrasos.append(
                    ClientaConRetraso(
                        cliente_id=clienta["id"],
                        nombre=clienta["nombre"],
                        tarea_id=paso.tarea_id,
                        paso=paso.nombre,
                        dias_retraso=paso.dias_retraso,
                    )
                )
            espera["equipo" if paso.por_revisar else paso.depende_de] += 1

    ids = [c["id"] for c in clientas]
    documentos = conexion.execute(
        """
        SELECT
            -- Los mismos que la cola de revisión (GET /api/documentos?estado=pendiente):
            -- de un paso «subir» sin terminar y de un recorrido abierto. Uno sin paso
            -- o de una clienta ya colocada no se puede revisar.
            count(*) FILTER (
                WHERE d.estado = 'pendiente' AND a.id IS NOT NULL AND a.fecha_fin IS NULL
                  AND t.estado IN ('pendiente', 'en_curso') AND p.tipo = 'subir'
            ) AS por_revisar,
            coalesce(
                array_agg(extract(epoch FROM d.revisado_en - d.subido_en) / 86400)
                    FILTER (WHERE d.revisado_en IS NOT NULL),
                '{}'
            ) AS dias
        FROM documento d
        LEFT JOIN tarea_cliente t ON t.id = d.tarea_cliente_id
        LEFT JOIN asignacion a ON a.id = t.asignacion_id
        LEFT JOIN paso p ON p.id = t.paso_id
        WHERE d.cliente_id = ANY(%s)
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


# --- Bloque 2 ---


def calcular_proceso(
    conexion: psycopg.Connection,
    clientas: list[dict],
    tareas: dict[int, list[dict]],
    hoy: Hoy,
) -> Proceso:
    plazos = leer_plazos(conexion)
    estados = Counter(c["estado"] for c in clientas)
    ritmos: Counter = Counter()
    por_fase: Counter = Counter()
    nombres_fase: dict[int, str] = {}
    por_perfil: dict[tuple[int, str], list[float]] = defaultdict(list)
    fases: dict[tuple[int, str], list[float]] = defaultdict(list)
    en_curso: Counter = Counter()
    for clienta in clientas:
        if not en_marcha(clienta):
            continue
        suyas = tareas.get(clienta["asignacion_id"], [])
        if clienta["estado"] == "activa":
            ritmo = calcular_avance(clienta, suyas, plazos).ritmo
            ritmos[ritmo.resultado if ritmo else "sin-datos"] += 1
            for t in suyas:
                if t["estado"] == "en_curso":
                    en_curso[t["paso_original_id"]] += 1
        fase, _ = buscar_fase_actual(suyas)
        if fase:
            por_fase[fase.id] += 1
            nombres_fase[fase.id] = fase.nombre
        if (avance := proporcion(suyas)) is not None:
            por_perfil[(clienta["perfil_id"], clienta["perfil"])].append(avance)
        for fase_id, nombre in dict.fromkeys((t["fase_id"], t["fase"]) for t in suyas):
            de_la_fase = [t for t in suyas if t["fase_id"] == fase_id]
            if (avance := proporcion(de_la_fase)) is not None:
                fases[(fase_id, nombre)].append(avance)

    # Dónde se atascan: los mismos retrasos que «Pasos con retraso hoy».
    original = {
        t["id"]: t["paso_original_id"] for lista in tareas.values() for t in lista
    }
    con_retraso = Counter(original[r.tarea_id] for r in hoy.pasos_con_retraso)
    nombres_paso = leer_nombres_de_pasos(conexion, set(en_curso))
    atascos = sorted(
        (
            Atasco(
                paso_id=paso_id,
                paso=nombres_paso[paso_id]["nombre"],
                fase=nombres_paso[paso_id]["fase"],
                en_curso=n,
                con_retraso=con_retraso[paso_id],
            )
            for paso_id, n in en_curso.items()
        ),
        key=lambda a: (-a.con_retraso, -a.en_curso, a.paso),
    )

    return Proceso(
        por_estado=PorEstado(**{e: estados[e] for e in PorEstado.model_fields}),
        por_ritmo=PorRitmo(
            bien=ritmos["bien"],
            lento=ritmos["lento"],
            empujon=ritmos["empujon"],
            con_datos=ritmos["bien"] + ritmos["lento"] + ritmos["empujon"],
            sin_datos=ritmos["sin-datos"],
        ),
        por_fase=sorted(
            (
                ClientasEnFase(fase_id=id_, fase=nombres_fase[id_], clientas=n)
                for id_, n in por_fase.items()
            ),
            key=lambda f: (-f.clientas, f.fase),
        ),
        sin_perfil=sum(
            c["estado"] in ("activa", "pausada") and not en_marcha(c) for c in clientas
        ),
        avance_por_perfil=media_avance(por_perfil),
        avance_por_fase=media_avance(fases),
        atascos=atascos,
        tiempo_por_paso=calcular_tiempos(conexion, clientas),
    )


def leer_nombres_de_pasos(
    conexion: psycopg.Connection, ids: set[int]
) -> dict[int, dict]:
    filas = conexion.execute(
        """
        SELECT p.id, p.nombre, p.dias_esperados, f.nombre AS fase
        FROM paso p
        JOIN fase f ON f.id = p.fase_id
        WHERE p.id = ANY(%s)
        """,
        (list(ids),),
    ).fetchall()
    return {f["id"]: f for f in filas}


def calcular_tiempos(
    conexion: psycopg.Connection, clientas: list[dict]
) -> list[TiempoPorPaso]:
    """Días activa entre el inicio y el fin de cada tarea hecha, por paso original.

    Entran todos los recorridos, también los cerrados y los de un perfil anterior.
    """
    ids = [c["id"] for c in clientas]
    asignaciones = [
        f["id"]
        for f in conexion.execute(
            "SELECT id FROM asignacion WHERE cliente_id = ANY(%s)", (ids,)
        ).fetchall()
    ]
    paradas = leer_paradas(conexion, ids)
    dias: dict[int, list[float]] = defaultdict(list)
    for lista in leer_tareas(conexion, asignaciones).values():
        for t in lista:
            if t["estado"] == "hecha" and t["fecha_inicio"] and t["fecha_fin"]:
                dias[t["paso_original_id"]].append(
                    contar_dias_activa(
                        t["fecha_inicio"], t["fecha_fin"], paradas[t["cliente_id"]]
                    )
                )
    pasos = leer_nombres_de_pasos(conexion, set(dias))
    tiempos = []
    for paso_id, valores in dias.items():
        bastantes = len(valores) >= MINIMO
        tiempos.append(
            TiempoPorPaso(
                paso_id=paso_id,
                paso=pasos[paso_id]["nombre"],
                fase=pasos[paso_id]["fase"],
                dias_esperados=pasos[paso_id]["dias_esperados"],
                mediana=round(median(valores), 1) if bastantes else None,
                p75=percentil(valores, 0.75) if bastantes else None,
                p90=percentil(valores, 0.90) if bastantes else None,
                muestras=len(valores),
            )
        )
    return sorted(tiempos, key=lambda t: (-t.muestras, t.paso))


# --- Bloque 3 ---

PLAZOS_EN_MESES = (3, 6, 12)


def porcentaje(parte: int, total: int) -> float | None:
    return round(parte / total * 100, 1) if total >= MINIMO else None


def calcular_resultados(
    conexion: psycopg.Connection, clientas: list[dict]
) -> Resultados:
    ids = [c["id"] for c in clientas]
    filas = conexion.execute(
        """
        WITH clientas AS (
            SELECT c.id, c.estado, c.fecha_alta,
                   -- Si se coloca más de una vez, cuenta la primera.
                   (SELECT min(fecha) FROM cambio_estado
                    WHERE cliente_id = c.id AND estado = 'colocada') AS colocada,
                   (SELECT max(fecha) FROM cambio_estado
                    WHERE cliente_id = c.id AND estado = 'baja') AS baja,
                   (SELECT min(fecha_inicio) FROM asignacion
                    WHERE cliente_id = c.id) AS primera_asignacion,
                   (SELECT id FROM asignacion WHERE cliente_id = c.id
                    ORDER BY fecha_fin DESC NULLS FIRST, id DESC LIMIT 1) AS asignacion_id
            FROM cliente c
            WHERE c.id = ANY(%(ids)s)
        )
        -- Para cada plazo: si empezó hace al menos tantos meses y si se colocó
        -- antes de cumplirlos.
        SELECT *,
               array(SELECT fecha_alta <= current_date - make_interval(months => m)
                     FROM unnest(%(meses)s::int[]) WITH ORDINALITY AS u (m, n)
                     ORDER BY n) AS cumple,
               array(SELECT coalesce(colocada < fecha_alta + make_interval(months => m),
                                     false)
                     FROM unnest(%(meses)s::int[]) WITH ORDINALITY AS u (m, n)
                     ORDER BY n) AS a_tiempo
        FROM clientas
        """,
        {"ids": ids, "meses": list(PLAZOS_EN_MESES)},
    ).fetchall()
    paradas = leer_paradas(conexion, ids)

    colocadas = []
    for i, meses in enumerate(PLAZOS_EN_MESES):
        cumplen = [f for f in filas if f["cumple"][i]]
        a_tiempo = sum(f["a_tiempo"][i] for f in cumplen)
        colocadas.append(
            Colocadas(
                meses=meses,
                clientas=len(cumplen),
                colocadas=a_tiempo,
                porcentaje=porcentaje(a_tiempo, len(cumplen)),
            )
        )

    # Solo cuentan las que están colocadas o de baja: una colocada que volvió a
    # activa todavía no ha terminado.
    colocadas_alguna_vez = [f for f in filas if f["colocada"]]
    terminan = [f for f in colocadas_alguna_vez if f["estado"] in ("colocada", "baja")]
    abandonan = [f for f in filas if f["estado"] == "baja" and not f["colocada"]]
    cerradas = len(terminan) + len(abandonan)

    tareas = leer_tareas(
        conexion, [f["asignacion_id"] for f in abandonan if f["asignacion_id"]]
    )
    en_curso: Counter = Counter()
    for f in abandonan:
        suyas = [
            t for t in tareas.get(f["asignacion_id"], []) if t["estado"] == "en_curso"
        ]
        if suyas:
            en_curso[suyas[0]["paso_original_id"]] += 1
    pasos = leer_nombres_de_pasos(conexion, set(en_curso))

    return Resultados(
        colocadas=colocadas,
        como_terminan=ComoTerminan(
            clientas=cerradas,
            terminan=len(terminan),
            abandonan=len(abandonan),
            porcentaje_terminan=porcentaje(len(terminan), cerradas),
            porcentaje_abandonan=porcentaje(len(abandonan), cerradas),
        ),
        abandonos=Abandonos(
            dias_hasta_la_baja=mediana(
                [
                    contar_dias_activa(f["fecha_alta"], f["baja"], paradas[f["id"]])
                    for f in abandonan
                ]
            ),
            pasos=sorted(
                (
                    PasoDeAbandono(
                        paso_id=paso_id,
                        paso=pasos[paso_id]["nombre"],
                        fase=pasos[paso_id]["fase"],
                        clientas=n,
                    )
                    for paso_id, n in en_curso.items()
                ),
                key=lambda p: (-p.clientas, p.paso),
            ),
        ),
        dias_hasta_colocarse=mediana(
            [
                contar_dias_activa(
                    f["primera_asignacion"], f["colocada"], paradas[f["id"]]
                )
                for f in colocadas_alguna_vez
                if f["primera_asignacion"]
            ]
        ),
    )


# --- Endpoint ---


@router.get("/api/metricas")
def ver_metricas(conexion: Conexion, filtros: Annotated[Filtros, Query()]) -> Metricas:
    clientas = leer_clientas(conexion, filtros)
    abiertas = [c["asignacion_id"] for c in clientas if c["asignacion_id"]]
    tareas = leer_tareas(conexion, abiertas)
    hoy = calcular_hoy(conexion, clientas, tareas)
    return Metricas(
        clientas=len(clientas),
        hoy=hoy,
        proceso=calcular_proceso(conexion, clientas, tareas, hoy),
        resultados=calcular_resultados(conexion, clientas),
    )
