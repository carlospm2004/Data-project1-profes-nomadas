"""Cómo va cada clienta: avance, pasos en curso, retrasos y ritmo.

Son dos comparaciones distintas:
- Retraso: los días que lleva en un paso, frente a los que espera el admin.
- Ritmo: los días desde el último hito, frente a lo que tardaron otras profes.

En las dos se cuentan solo los días en que ha estado activa (ver pausas.py).

El admin lo ve siempre todo. La profe (vista=profe), solo los tiempos de los pasos en los
que el admin lo ha elegido (paso.tiempos_visibles).
"""

from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.db import obtener_conexion
from app.pausas import contar_dias_activa, leer_paradas

router = APIRouter(tags=["progreso"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]
# Para quién es la respuesta. La pide el portal; cuando haya login, saldrá del usuario.
Vista = Literal["admin", "profe"]

# Con menos profes en un tramo, el ritmo no se calcula.
MINIMO_PROFES = 5
# El histórico es solo de Irlanda y duracion_normal no distingue países.
PAIS_DEL_HISTORICO = "IE"


class FaseActual(BaseModel):
    id: int
    nombre: str
    posicion: int  # «Fase 2 de 6»: 2


class PasoEnCurso(BaseModel):
    tarea_id: int
    nombre: str
    fase: str
    depende_de: Literal["profe", "equipo", "externo"]
    dias: int | None
    dias_esperados: int | None
    # 0 si va a tiempo. Vacío si no hay días esperados o la clienta está en pausa.
    dias_retraso: int | None
    # Ya ha entregado el documento y falta revisarlo: el retraso no es suyo.
    por_revisar: bool


class LoNormal(BaseModel):
    dias_p25: float
    dias_mediana: float
    dias_p75: float
    dias_p90: float
    muestras: int  # con cuántas profes se ha calculado


class Tramo(BaseModel):
    desde: str
    hasta: str
    dias: int  # los que lleva desde el primer hito
    normal: LoNormal | None  # vacío si no hay datos suficientes para comparar


class Ritmo(BaseModel):
    resultado: Literal["bien", "lento", "empujon", "sin-datos"]
    tramo: Tramo | None  # vacío si no hay dos hitos entre los que medir


class Avance(BaseModel):
    """Lo que se enseña de cada clienta en el listado."""

    # Los omitidos no cuentan: ni hechos ni en el total.
    pasos_hechos: int
    pasos_total: int
    # Más de uno si hay fases en paralelo. El primero es el próximo paso.
    pasos_en_curso: list[PasoEnCurso]
    # Vacío si no está activa: en pausa, colocada o de baja no se compara.
    ritmo: Ritmo | None


class Aviso(BaseModel):
    tipo: Literal["documento_rechazado", "paso_con_retraso", "paso_disponible"]
    tarea_id: int
    paso: str
    comentario: str | None = None  # por qué se rechazó el documento


class Progreso(Avance):
    estado: str
    fase_actual: FaseActual | None  # la primera sin terminar
    fases_total: int
    avisos: list[Aviso]


def leer_clientas(
    conexion: psycopg.Connection, cliente_id: int | None = None
) -> list[dict]:
    """Las clientas (o solo una) con su asignación activa o, si no hay, la última."""
    return conexion.execute(
        """
        SELECT DISTINCT ON (c.id)
               c.id, c.estado, c.programa_id, pais.codigo_iso AS destino,
               a.id AS asignacion_id, a.fecha_fin AS recorrido_cerrado
        FROM cliente c
        JOIN pais ON pais.id = c.pais_destino_id
        LEFT JOIN asignacion a ON a.cliente_id = c.id
        WHERE %(id)s::int IS NULL OR c.id = %(id)s
        ORDER BY c.id, a.fecha_fin DESC NULLS FIRST, a.id DESC
        """,
        {"id": cliente_id},
    ).fetchall()


def leer_tareas(
    conexion: psycopg.Connection, asignaciones: list[int]
) -> dict[int, list[dict]]:
    """Las tareas de cada asignación, en el orden del recorrido.

    Si se ha quitado una fase del perfil, sus tareas no salen.
    """
    filas = conexion.execute(
        """
        SELECT t.asignacion_id, t.id, t.estado, t.fecha_inicio, t.fecha_fin,
               a.cliente_id, current_date AS hoy,
               -- Las versiones de un paso (#39) se agrupan con su original.
               coalesce(p.version_de, p.id) AS paso_original_id,
               p.nombre, p.depende_de, p.dias_esperados, p.tiempos_visibles,
               f.id AS fase_id, f.nombre AS fase,
               h.id AS hito_id, h.nombre AS hito, h.orden AS orden_hito,
               doc.estado AS documento, doc.comentario_revision
        FROM tarea_cliente t
        JOIN asignacion a ON a.id = t.asignacion_id
        JOIN paso p ON p.id = t.paso_id
        JOIN fase f ON f.id = p.fase_id
        JOIN perfil_fase pf ON pf.perfil_id = a.perfil_id AND pf.fase_id = f.id
        LEFT JOIN hito h ON h.id = p.hito_id
        -- El último documento que subió para el paso: es el que cuenta.
        LEFT JOIN LATERAL (
            SELECT d.estado, d.comentario_revision
            FROM documento d
            WHERE d.tarea_cliente_id = t.id
            ORDER BY d.subido_en DESC, d.id DESC
            LIMIT 1
        ) doc ON true
        WHERE a.id = ANY(%s)
        ORDER BY pf.orden, f.id, p.orden
        """,
        (asignaciones,),
    ).fetchall()
    tareas: dict[int, list[dict]] = {id_: [] for id_ in asignaciones}
    paradas = leer_paradas(conexion, list({f["cliente_id"] for f in filas}))
    for fila in filas:
        for dias, fecha in (
            ("dias_desde_inicio", fila["fecha_inicio"]),
            ("dias_desde_fin", fila["fecha_fin"]),
        ):
            fila[dias] = fecha and contar_dias_activa(
                fecha, fila["hoy"], paradas[fila["cliente_id"]]
            )
        tareas[fila["asignacion_id"]].append(fila)
    return tareas


def leer_plazos(conexion: psycopg.Connection) -> dict[tuple, dict]:
    """Lo que se suele tardar en cada tramo, por programa, hito inicial y final."""
    filas = conexion.execute(
        """
        SELECT programa_id, hito_desde_id, hito_hasta_id,
               dias_p25, dias_mediana, dias_p75, dias_p90, muestras
        FROM duracion_normal
        """
    ).fetchall()
    return {
        (f["programa_id"], f["hito_desde_id"], f["hito_hasta_id"]): f for f in filas
    }


def describir_paso(tarea: dict, activa: bool) -> PasoEnCurso:
    dias, esperados = tarea["dias_desde_inicio"], tarea["dias_esperados"]
    retraso = None
    if activa and dias is not None and esperados is not None:
        retraso = max(dias - esperados, 0)
    return PasoEnCurso(
        tarea_id=tarea["id"],
        nombre=tarea["nombre"],
        fase=tarea["fase"],
        depende_de=tarea["depende_de"],
        dias=dias,
        dias_esperados=esperados,
        dias_retraso=retraso,
        por_revisar=tarea["documento"] == "pendiente",
    )


def buscar_tramo(tareas: list[dict]) -> tuple[dict, dict] | None:
    """El último hito alcanzado y el siguiente de su recorrido.

    Un hito anterior que nadie marcó no cuenta: el tramo parte del más avanzado.
    """
    hitos = [t for t in tareas if t["hito_id"]]
    hechos = [t for t in hitos if t["estado"] == "hecha"]
    if not hechos:
        return None
    ultimo = max(hechos, key=lambda t: t["orden_hito"])
    siguientes = [
        t
        for t in hitos
        if t["estado"] in ("pendiente", "en_curso")
        and t["orden_hito"] > ultimo["orden_hito"]
    ]
    if not siguientes:
        return None
    return ultimo, min(siguientes, key=lambda t: t["orden_hito"])


def calcular_ritmo(clienta: dict, tareas: list[dict], plazos: dict) -> Ritmo:
    tramo = buscar_tramo(tareas)
    if not tramo:
        return Ritmo(resultado="sin-datos", tramo=None)
    ultimo, siguiente = tramo
    dias = ultimo["dias_desde_fin"]

    normal = None
    if clienta["destino"] == PAIS_DEL_HISTORICO:
        normal = plazos.get(
            (clienta["programa_id"], ultimo["hito_id"], siguiente["hito_id"])
        )
    if not normal or normal["muestras"] < MINIMO_PROFES:
        normal, resultado = None, "sin-datos"
    elif dias > normal["dias_p90"]:
        resultado = "empujon"
    elif dias > normal["dias_p75"]:
        resultado = "lento"
    else:
        resultado = "bien"
    return Ritmo(
        resultado=resultado,
        tramo=Tramo(
            desde=ultimo["hito"], hasta=siguiente["hito"], dias=dias, normal=normal
        ),
    )


def calcular_avance(clienta: dict, tareas: list[dict], plazos: dict) -> Avance:
    abierto = not clienta["recorrido_cerrado"]
    activa = abierto and clienta["estado"] == "activa"
    en_marcha = abierto and clienta["estado"] in ("activa", "pausada")
    cuentan = [t for t in tareas if t["estado"] != "omitida"]
    return Avance(
        pasos_hechos=sum(t["estado"] == "hecha" for t in cuentan),
        pasos_total=len(cuentan),
        pasos_en_curso=[
            describir_paso(t, activa)
            for t in tareas
            if en_marcha and t["estado"] == "en_curso"
        ],
        ritmo=calcular_ritmo(clienta, tareas, plazos) if activa else None,
    )


def calcular_avances(conexion: psycopg.Connection) -> dict[int, Avance]:
    """El avance de todas las clientas, por su id."""
    clientas = leer_clientas(conexion)
    tareas = leer_tareas(
        conexion, [c["asignacion_id"] for c in clientas if c["asignacion_id"]]
    )
    plazos = leer_plazos(conexion)
    return {
        c["id"]: calcular_avance(c, tareas.get(c["asignacion_id"], []), plazos)
        for c in clientas
    }


def buscar_fase_actual(tareas: list[dict]) -> tuple[FaseActual | None, int]:
    """La primera fase sin terminar y cuántas hay en total."""
    fases = list(dict.fromkeys((t["fase_id"], t["fase"]) for t in tareas))
    for posicion, (id_, nombre) in enumerate(fases, start=1):
        if any(
            t["fase_id"] == id_ and t["estado"] in ("pendiente", "en_curso")
            for t in tareas
        ):
            return FaseActual(id=id_, nombre=nombre, posicion=posicion), len(fases)
    return None, len(fases)


def buscar_avisos(tareas: list[dict], pasos: list[PasoEnCurso]) -> list[Aviso]:
    """Primero lo que hay que corregir, luego los retrasos y luego lo que puede hacer."""
    # La espera de revisión sigue contando en la duración total del paso, pero
    # no requiere una acción de la profe ni debe avisarle de un retraso.
    pendientes_revision = {t["id"] for t in tareas if t["documento"] == "pendiente"}
    rechazados = {
        t["id"]: Aviso(
            tipo="documento_rechazado",
            tarea_id=t["id"],
            paso=t["nombre"],
            comentario=t["comentario_revision"],
        )
        for t in tareas
        if t["documento"] == "rechazado" and t["estado"] in ("pendiente", "en_curso")
    }
    retrasos = [
        Aviso(tipo="paso_con_retraso", tarea_id=p.tarea_id, paso=p.nombre)
        for p in pasos
        if p.dias_retraso and p.tarea_id not in pendientes_revision
    ]
    # Si depende del equipo o de un tercero, la profe no puede hacer nada todavía.
    disponibles = [
        Aviso(tipo="paso_disponible", tarea_id=p.tarea_id, paso=p.nombre)
        for p in pasos
        if p.depende_de == "profe"
        and not p.dias_retraso
        and p.tarea_id not in rechazados
        and p.tarea_id not in pendientes_revision
    ]
    return [*rechazados.values(), *retrasos, *disponibles]


def ocultar_tiempos(avance: Avance, tareas: list[dict]) -> None:
    """Quita lo que la profe no tiene que ver de los pasos sin tiempos visibles.

    El ritmo es de todo el recorrido: con varios pasos a la vez, basta uno que los
    oculte para no enseñarlo.
    """
    visibles = {t["id"] for t in tareas if t["tiempos_visibles"]}
    ocultos = [p for p in avance.pasos_en_curso if p.tarea_id not in visibles]
    for paso in ocultos:
        paso.dias = paso.dias_esperados = paso.dias_retraso = None
    if ocultos or not avance.pasos_en_curso:
        avance.ritmo = None


@router.get("/api/clientas/{cliente_id}/progreso")
def ver_progreso(
    cliente_id: int, conexion: Conexion, vista: Vista = "admin"
) -> Progreso:
    clientas = leer_clientas(conexion, cliente_id)
    if not clientas:
        raise HTTPException(404, "No se encontró la clienta.")
    clienta = clientas[0]
    asignacion_id = clienta["asignacion_id"]
    tareas = (
        leer_tareas(conexion, [asignacion_id])[asignacion_id] if asignacion_id else []
    )
    avance = calcular_avance(clienta, tareas, leer_plazos(conexion))
    fase_actual, fases_total = buscar_fase_actual(tareas)
    # Sin ritmo no está activa: en pausa o terminada no se avisa de nada.
    activa = avance.ritmo is not None
    if vista == "profe":
        ocultar_tiempos(avance, tareas)
    avisos = buscar_avisos(tareas, avance.pasos_en_curso) if activa else []
    return Progreso(
        **avance.model_dump(),
        estado=clienta["estado"],
        fase_actual=fase_actual,
        fases_total=fases_total,
        avisos=avisos,
    )
