"""Listado de clientas y asignación de recorridos."""

from datetime import date
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.db import obtener_conexion
from app.pausas import contar_dias_activa, leer_paradas
from app.progreso import Avance, Vista, calcular_avances
from app.tareas import (
    buscar_bloqueante,
    leer_recorrido,
    recolocar_recorrido,
    sin_terminar,
)

router = APIRouter(tags=["clientas"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]


class Clienta(BaseModel):
    id: int
    nombre: str | None
    apellidos: str | None
    estado: str
    programa: str
    destino: str
    responsable: str | None
    perfil: str | None
    avance: Avance


@router.get("/api/clientas")
def listar_clientas(conexion: Conexion) -> list[Clienta]:
    filas = conexion.execute(
        """
        SELECT c.id, cc.nombre, cc.apellidos, c.estado,
               p.nombre AS programa, pd.nombre AS destino, u.nombre AS responsable,
               pf.nombre AS perfil
        FROM cliente AS c
        LEFT JOIN cliente_contacto AS cc ON cc.cliente_id = c.id
        JOIN programa AS p ON p.id = c.programa_id
        JOIN pais AS pd ON pd.id = c.pais_destino_id
        LEFT JOIN usuario AS u ON u.id = c.responsable_id
        LEFT JOIN asignacion AS a ON a.cliente_id = c.id AND a.fecha_fin IS NULL
        LEFT JOIN perfil AS pf ON pf.id = a.perfil_id
        ORDER BY c.id
        """
    ).fetchall()
    avances = calcular_avances(conexion)
    return [Clienta(**fila, avance=avances[fila["id"]]) for fila in filas]


class AsignacionNueva(BaseModel):
    perfil_id: int = Field(gt=0)
    # El recorrido cerrado con ese perfil en el que sigue. Sin él, empieza de cero.
    seguir_asignacion_id: int | None = Field(default=None, gt=0)


class AsignacionCreada(BaseModel):
    asignacion_id: int
    tareas_generadas: int  # 0 si sigue en uno que ya tenía


def retomar_recorrido(
    conexion: psycopg.Connection, cliente_id: int, datos: AsignacionNueva
) -> None:
    """Reabre un recorrido que se cerró al quitarle el perfil. Conserva lo hecho."""
    try:
        abierto = conexion.execute(
            """
            UPDATE asignacion SET fecha_fin = NULL
            WHERE id = %s AND cliente_id = %s AND perfil_id = %s
              AND fecha_fin IS NOT NULL
            RETURNING id
            """,
            (datos.seguir_asignacion_id, cliente_id, datos.perfil_id),
        ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "La clienta ya tiene un perfil activo.") from None
    if not abierto:
        raise HTTPException(409, "No tiene un recorrido cerrado con ese perfil.")
    # Las fases del perfil pueden haber cambiado mientras estaba cerrado.
    recolocar_recorrido(conexion, abierto["id"])


@router.post(
    "/api/clientas/{cliente_id}/asignaciones", status_code=status.HTTP_201_CREATED
)
def asignar_perfil(
    cliente_id: int, datos: AsignacionNueva, conexion: Conexion
) -> AsignacionCreada:
    with conexion.transaction():
        clienta = conexion.execute(
            "SELECT estado, programa_id, pais_origen_id, pais_destino_id FROM cliente WHERE id = %s FOR SHARE",
            (cliente_id,),
        ).fetchone()
        if not clienta:
            raise HTTPException(404, "No se encontró la clienta.")
        estado = clienta.pop("estado")
        if estado == "colocada":
            raise HTTPException(409, "La clienta está colocada. Pásala antes a activa.")
        if estado == "baja":
            raise HTTPException(409, "La clienta está de baja.")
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

        if datos.seguir_asignacion_id is not None:
            retomar_recorrido(conexion, cliente_id, datos)
            return AsignacionCreada(
                asignacion_id=datos.seguir_asignacion_id, tareas_generadas=0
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
            JOIN paso p ON p.fase_id = pf.fase_id AND p.retirado_en IS NULL
            WHERE pf.perfil_id = %s
            """,
            (asignacion["id"], datos.perfil_id),
        ).rowcount
        if not tareas:
            raise HTTPException(409, "El perfil todavía no tiene pasos.")
        # El primer paso queda en curso desde el inicio del recorrido.
        recolocar_recorrido(conexion, asignacion["id"])
        return AsignacionCreada(asignacion_id=asignacion["id"], tareas_generadas=tareas)


class RecorridoAnterior(BaseModel):
    asignacion_id: int
    fecha_fin: date
    pasos_hechos: int
    pasos_omitidos: int
    documentos: int


class PerfilDisponible(BaseModel):
    id: int
    nombre: str
    pasos: int
    # Los que cerró con ese perfil, por si sigue en uno. El último, primero.
    anteriores: list[RecorridoAnterior]


@router.get("/api/clientas/{cliente_id}/perfiles")
def perfiles_disponibles(cliente_id: int, conexion: Conexion) -> list[PerfilDisponible]:
    return conexion.execute(
        """
        SELECT p.id, p.nombre, count(*) AS pasos,
               (SELECT coalesce(json_agg(json_build_object(
                    'asignacion_id', a.id, 'fecha_fin', a.fecha_fin,
                    'pasos_hechos', (SELECT count(*) FROM tarea_cliente t
                                     WHERE t.asignacion_id = a.id AND t.estado = 'hecha'),
                    'pasos_omitidos', (SELECT count(*) FROM tarea_cliente t
                                       WHERE t.asignacion_id = a.id
                                         AND t.estado = 'omitida'),
                    'documentos', (SELECT count(*) FROM documento d
                                   JOIN tarea_cliente t ON t.id = d.tarea_cliente_id
                                   WHERE t.asignacion_id = a.id))
                    ORDER BY a.fecha_fin DESC, a.id DESC), '[]')
                FROM asignacion a
                WHERE a.cliente_id = c.id AND a.perfil_id = p.id
                  AND a.fecha_fin IS NOT NULL) AS anteriores
        FROM cliente c
        JOIN perfil p USING (programa_id, pais_origen_id, pais_destino_id)
        JOIN perfil_fase pf ON pf.perfil_id = p.id
        JOIN paso ON paso.fase_id = pf.fase_id AND paso.retirado_en IS NULL
        WHERE c.id = %s AND p.activo
        GROUP BY p.id, c.id
        ORDER BY p.nombre
        """,
        (cliente_id,),
    ).fetchall()


class Material(BaseModel):
    """El contenido que acompaña a un paso."""

    id: int
    tipo: Literal["video", "documento", "enlace"]
    titulo: str
    url_externa: str | None
    tamano_bytes: int | None
    duracion_seg: int | None
    tiene_fichero: bool


class Pregunta(BaseModel):
    id: int
    pregunta: str
    respuesta: str


class PasoBloqueante(BaseModel):
    nombre: str
    fase: str


class Tarea(BaseModel):
    id: int
    nombre: str
    tipo: Literal["ver", "subir", "marcar"]
    depende_de: Literal["profe", "equipo", "externo"]
    bloqueante: bool
    estado: Literal["pendiente", "en_curso", "hecha", "omitida"]
    fecha_inicio: date | None
    fecha_fin: date | None
    dias_en_curso: int | None  # sin los que ha estado parada
    dias_esperados: int | None
    # El paso que hay que completar antes. Vacío si nada la frena o ya está terminada.
    bloqueada_por: PasoBloqueante | None
    # Cómo está el último que entregó. Vacío si no ha entregado ninguno.
    documento: Literal["pendiente", "aceptado", "rechazado"] | None
    material: Material | None
    preguntas: list[Pregunta]  # solo las activas de este paso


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
def ver_recorrido(
    cliente_id: int, conexion: Conexion, vista: Vista = "admin"
) -> Recorrido:
    """Con vista=profe, los pasos sin tiempos visibles van sin fechas ni días."""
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
        SELECT f.id AS fase_id, f.nombre AS fase, pf.orden, t.id, p.nombre, p.tipo,
               p.depende_de, p.bloqueante, p.dias_esperados, p.tiempos_visibles,
               t.estado, t.fecha_inicio, t.fecha_fin,
               coalesce(%s::date, current_date) AS hasta,
               CASE WHEN c.id IS NOT NULL THEN json_build_object(
                   'id', c.id, 'tipo', c.tipo, 'titulo', c.titulo,
                   'url_externa', c.url_externa, 'tamano_bytes', c.tamano_bytes,
                   'duracion_seg', c.duracion_seg,
                   'tiene_fichero', c.ruta_bucket IS NOT NULL
               ) END AS material,
               (SELECT d.estado FROM documento d
                WHERE d.tarea_cliente_id = t.id
                ORDER BY d.subido_en DESC, d.id DESC
                LIMIT 1) AS documento,
               (SELECT coalesce(json_agg(json_build_object(
                           'id', q.id, 'pregunta', q.pregunta, 'respuesta', q.respuesta
                       ) ORDER BY q.orden, q.id), '[]')
                FROM faq q
                -- Una copia de un paso usa las preguntas del original.
                WHERE q.paso_id = coalesce(p.version_de, p.id) AND q.activa) AS preguntas
        FROM tarea_cliente t
        JOIN paso p ON p.id = t.paso_id
        JOIN fase f ON f.id = p.fase_id
        LEFT JOIN contenido c ON c.id = p.contenido_id
        LEFT JOIN perfil_fase pf ON pf.fase_id = f.id AND pf.perfil_id = %s
        WHERE t.asignacion_id = %s
        ORDER BY pf.orden, f.id, p.orden
        """,
        (ficha["fecha_fin"], ficha["perfil_id"], ficha["asignacion_id"]),
    ).fetchall()
    recorrido = leer_recorrido(conexion, ficha["asignacion_id"])
    paradas = leer_paradas(conexion, [cliente_id])[cliente_id]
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
        dias = None
        if fila["estado"] == "en_curso" and fila["fecha_inicio"]:
            dias = contar_dias_activa(fila["fecha_inicio"], fila["hasta"], paradas)
        if vista == "profe" and not fila["tiempos_visibles"]:
            dias = None
            fila |= {"fecha_inicio": None, "fecha_fin": None, "dias_esperados": None}
        frena = sin_terminar(fila) and buscar_bloqueante(recorrido, fila["id"])
        fases[-1].tareas.append(
            Tarea(**fila, dias_en_curso=dias, bloqueada_por=frena or None)
        )
    return Recorrido(**ficha, fases=fases)
