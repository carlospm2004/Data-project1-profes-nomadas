"""Seguimiento de las tareas del recorrido de una clienta.

Nadie pulsa «empezar»: las tareas se ponen en curso solas cuando les toca.
"""

from datetime import date, datetime
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.db import obtener_conexion

router = APIRouter(tags=["tareas"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]

# Qué se puede pedir desde cada estado. «pendiente» es deshacer.
# Omitir y deshacer serán solo del admin: se comprobará cuando haya login.
CAMBIOS_PERMITIDOS = {
    "pendiente": ["hecha", "omitida"],
    "en_curso": ["hecha", "omitida"],
    "hecha": ["pendiente"],
    "omitida": ["pendiente"],
}


class CambioTarea(BaseModel):
    estado: Literal["pendiente", "hecha", "omitida"]
    # El día real en que se completó o se omitió; si no llega, es hoy.
    # Con «hecha» en una tarea que ya lo está, corrige su fecha de fin.
    fecha: date | None = None


class TareaAfectada(BaseModel):
    id: int
    nombre: str
    estado: str


class TareaActualizada(BaseModel):
    id: int
    estado: str
    fecha_inicio: date | None
    fecha_fin: date | None
    fecha_registro: datetime | None
    # Al deshacer un paso bloqueante: las tareas posteriores que siguen hechas.
    posteriores_afectadas: list[TareaAfectada]


def leer_recorrido(conexion: psycopg.Connection, asignacion_id: int) -> list[dict]:
    """Las tareas de una asignación, en el orden del recorrido.

    Si se ha quitado una fase del perfil, sus tareas no salen: ni frenan ni se frenan.
    """
    return conexion.execute(
        """
        SELECT t.id, t.estado, t.fecha_inicio, t.fecha_fin,
               p.nombre, p.orden, p.bloqueante,
               p.fase_id, f.nombre AS fase, pf.orden AS orden_fase,
               a.fecha_inicio AS inicio_recorrido
        FROM tarea_cliente t
        JOIN asignacion a ON a.id = t.asignacion_id
        JOIN paso p ON p.id = t.paso_id
        JOIN fase f ON f.id = p.fase_id
        JOIN perfil_fase pf ON pf.perfil_id = a.perfil_id AND pf.fase_id = f.id
        WHERE a.id = %s
        ORDER BY pf.orden, f.id, p.orden
        """,
        (asignacion_id,),
    ).fetchall()


def sin_terminar(tarea: dict) -> bool:
    return tarea["estado"] in ("pendiente", "en_curso")


def va_despues(tarea: dict, otra: dict) -> bool:
    """Si la tarea va después de la otra en el recorrido.

    Va después si está más adelante en la misma fase o en una fase posterior.
    Las fases con el mismo orden van en paralelo: ninguna va después de la otra.
    """
    if tarea["fase_id"] == otra["fase_id"]:
        return tarea["orden"] > otra["orden"]
    return tarea["orden_fase"] > otra["orden_fase"]


def le_toca(tarea: dict, recorrido: list[dict]) -> bool:
    """A una tarea le toca cuando no queda ninguna sin terminar antes que ella."""
    return not any(sin_terminar(otra) and va_despues(tarea, otra) for otra in recorrido)


def calcular_inicio(tarea: dict, recorrido: list[dict]) -> date:
    """El día en que se terminó lo anterior o, si no hay nada, el del recorrido.

    Un paso omitido cuando estaba en curso cuenta como terminado el día en que se
    omitió. Si no había empezado, no tiene fecha y se salta.
    """
    fines = [
        otra["fecha_fin"]
        for otra in recorrido
        if otra["fecha_fin"] and va_despues(tarea, otra)
    ]
    return max([tarea["inicio_recorrido"], *fines])


def recolocar_recorrido(conexion: psycopg.Connection, asignacion_id: int) -> None:
    """Pone en curso las tareas a las que les toca y devuelve a pendiente las demás.

    Con fases en paralelo hay una en curso por fase. Las hechas y las omitidas no se
    tocan. Las nuevas empiezan cuando se terminó lo anterior.
    """
    recorrido = leer_recorrido(conexion, asignacion_id)
    for tarea in recorrido:
        toca = le_toca(tarea, recorrido)
        if tarea["estado"] == "pendiente" and toca:
            conexion.execute(
                "UPDATE tarea_cliente SET estado = 'en_curso', fecha_inicio = %s WHERE id = %s",
                (calcular_inicio(tarea, recorrido), tarea["id"]),
            )
        elif tarea["estado"] == "en_curso" and not toca:
            conexion.execute(
                "UPDATE tarea_cliente SET estado = 'pendiente', fecha_inicio = NULL WHERE id = %s",
                (tarea["id"],),
            )


def mover_siguientes(recorrido: list[dict], tarea_id: int, fin: date) -> list[dict]:
    """Los inicios que cambian al corregir la fecha de fin de una tarea.

    Solo se mueven las tareas que empezaron cuando acabó lo anterior; las que se
    adelantaron conservan su inicio. Da un error si alguna acabaría antes de empezar.
    """
    corregido = [
        {**t, "fecha_fin": fin} if t["id"] == tarea_id else t for t in recorrido
    ]
    movidas = []
    for tarea in recorrido:
        inicio = calcular_inicio(tarea, corregido)
        anterior = calcular_inicio(tarea, recorrido)
        if inicio != anterior and tarea["fecha_inicio"] == anterior:
            movidas.append({**tarea, "fecha_inicio": inicio})
    acaban_antes = [
        t for t in movidas if t["fecha_fin"] and t["fecha_fin"] < t["fecha_inicio"]
    ]
    if acaban_antes:
        primera = min(acaban_antes, key=lambda t: t["fecha_fin"])
        raise HTTPException(
            422,
            f"La fecha no puede ser posterior al {primera['fecha_fin']:%d/%m/%Y}, "
            f"cuando terminó «{primera['nombre']}».",
        )
    return movidas


def inicio_al_adelantarse(tarea: dict, recorrido: list[dict]) -> date:
    """Inicio de una tarea que se completa antes de que le toque.

    Es el de la tarea en curso de su fase; si no hay, el más antiguo de las que
    estén en curso; y si no hay ninguna, el del recorrido.
    """
    en_curso = [t for t in recorrido if t["estado"] == "en_curso" and t["fecha_inicio"]]
    de_su_fase = [t for t in en_curso if t["fase_id"] == tarea["fase_id"]]
    inicios = [t["fecha_inicio"] for t in de_su_fase or en_curso]
    return min(inicios, default=tarea["inicio_recorrido"])


def buscar_bloqueante(recorrido: list[dict], tarea_id: int) -> dict | None:
    """El primer paso bloqueante sin terminar que frena la tarea, si lo hay."""
    for tarea in recorrido:
        if tarea["id"] == tarea_id:
            for otra in recorrido:
                frena = otra["bloqueante"] and sin_terminar(otra)
                if frena and va_despues(tarea, otra):
                    return otra
    return None


def buscar_afectadas(recorrido: list[dict], tarea_id: int) -> list[dict]:
    """Las tareas hechas que van después de un paso bloqueante."""
    for tarea in recorrido:
        if tarea["id"] == tarea_id and tarea["bloqueante"]:
            return [
                otra
                for otra in recorrido
                if otra["estado"] == "hecha" and va_despues(otra, tarea)
            ]
    return []


def comprobar_bloqueante(recorrido: list[dict], tarea_id: int) -> None:
    """Una entrega o finalización no puede adelantarse a un bloqueante."""
    bloqueante = buscar_bloqueante(recorrido, tarea_id)
    if bloqueante:
        raise HTTPException(
            409,
            f"Antes hay que completar «{bloqueante['nombre']}» "
            f"(fase «{bloqueante['fase']}»).",
        )


def reservar_asignacion(conexion: psycopg.Connection, tarea_id: int) -> None:
    """Serializa cambios de tareas, entregas y revisiones de una asignación."""
    conexion.execute(
        """
        SELECT id FROM asignacion
        WHERE id = (SELECT asignacion_id FROM tarea_cliente WHERE id = %s)
        FOR UPDATE
        """,
        (tarea_id,),
    )


def buscar_tarea(conexion: psycopg.Connection, tarea_id: int) -> dict:
    """Lee la tarea después de reservar su asignación."""
    tarea = conexion.execute(
        """
        SELECT t.estado, t.fecha_inicio, t.fecha_registro, t.asignacion_id, p.tipo,
               p.fase_id, p.orden, pf.orden AS orden_fase,
               a.fecha_inicio AS inicio_recorrido,
               a.fecha_fin AS recorrido_cerrado,
               current_date AS hoy, now() AS ahora
        FROM tarea_cliente t
        JOIN asignacion a ON a.id = t.asignacion_id
        JOIN paso p ON p.id = t.paso_id
        LEFT JOIN perfil_fase pf
            ON pf.perfil_id = a.perfil_id AND pf.fase_id = p.fase_id
        WHERE t.id = %s
        """,
        (tarea_id,),
    ).fetchone()
    if tarea is None:
        raise HTTPException(404, "No se encontró la tarea.")
    return tarea


def leer_tareas_con_documentos_pendientes(
    conexion: psycopg.Connection, asignacion_id: int
) -> list[dict]:
    """Estados y fechas que un cambio manual no puede alterar mientras se revisan."""
    return conexion.execute(
        """
        SELECT t.id, t.estado, t.fecha_inicio, t.fecha_fin, t.fecha_registro
        FROM tarea_cliente t
        WHERE t.asignacion_id = %s AND EXISTS (
            SELECT 1 FROM documento d
            WHERE d.tarea_cliente_id = t.id AND d.estado = 'pendiente'
        )
        ORDER BY t.id
        """,
        (asignacion_id,),
    ).fetchall()


def validar_inicio_documental(conexion: psycopg.Connection, tarea: dict) -> None:
    """El inicio formal puede seguir a la entrega, pero no a su aceptación."""
    limite = conexion.execute(
        """
        SELECT min(revisado_en::date) AS fecha
        FROM documento
        WHERE tarea_cliente_id = %s AND estado = 'aceptado'
        """,
        (tarea["id"],),
    ).fetchone()["fecha"]
    if limite is not None and tarea["fecha_inicio"] > limite:
        raise HTTPException(
            422,
            f"El inicio de «{tarea['nombre']}» no puede ser posterior al "
            f"{limite:%d/%m/%Y}, cuando se aceptó su documento.",
        )


def validar_tareas_protegidas(
    anteriores: list[dict], actuales: list[dict], *, permitir_inicio: bool = False
) -> None:
    """Solo la recolocación puede iniciar una tarea pendiente con una entrega.

    Se llama antes y después de recolocar, para no autorizar cambios de fechas
    o estado introducidos por la operación principal o la propagación de #68.
    """
    esperadas = {t["id"]: t for t in anteriores}
    if permitir_inicio:
        for actual in actuales:
            anterior = esperadas.get(actual["id"])
            if (
                anterior is not None
                and anterior["estado"] == "pendiente"
                and all(
                    anterior[c] is None
                    for c in ("fecha_inicio", "fecha_fin", "fecha_registro")
                )
                and actual["estado"] == "en_curso"
                and actual["fecha_inicio"] is not None
            ):
                esperadas[actual["id"]] = anterior | {
                    "estado": "en_curso",
                    "fecha_inicio": actual["fecha_inicio"],
                }
    if esperadas != {t["id"]: t for t in actuales}:
        raise HTTPException(
            409, "El cambio alteraría una tarea con documentos pendientes de revisión."
        )


@router.patch("/api/tareas/{tarea_id}")
def cambiar_tarea(
    tarea_id: int, datos: CambioTarea, conexion: Conexion
) -> TareaActualizada:
    """Completa, omite, deshace o corrige fechas con las reglas del recorrido.

    Una subir solo admite hecha con fecha si ya está hecha y tiene un aceptado.
    La corrección conserva los timestamps; su autorización admin queda pendiente
    del login, al igual que omitir y deshacer.
    """
    with conexion.transaction():
        reservar_asignacion(conexion, tarea_id)
        tarea = buscar_tarea(conexion, tarea_id)
        if (
            datos.estado == "hecha"
            and tarea["tipo"] == "subir"
            and not (tarea["estado"] == "hecha" and datos.fecha is not None)
        ):
            raise HTTPException(
                409,
                "Las tareas de tipo subir solo se completan al aceptar un documento.",
            )
        if datos.estado == "pendiente":
            aceptado = conexion.execute(
                "SELECT id FROM documento"
                " WHERE tarea_cliente_id = %s AND estado = 'aceptado' LIMIT 1",
                (tarea_id,),
            ).fetchone()
            if aceptado:
                raise HTTPException(
                    409, "No se puede deshacer una tarea con un documento aceptado."
                )
        return aplicar_cambio(tarea_id, datos, conexion, tarea)


def aplicar_cambio(
    tarea_id: int, datos: CambioTarea, conexion: psycopg.Connection, tarea: dict
) -> TareaActualizada:
    """Aplica las reglas de #60 y #68 dentro de la transacción del llamador.

    El endpoint manual limita las operaciones documentales antes. La revisión
    llama aquí tras registrar la aceptación o rectificación, sin confirmarla.
    No cambia las reglas de recolocación ni permite elegir ese origen por HTTP.
    """
    if not tarea:
        raise HTTPException(404, "No se encontró la tarea.")
    if tarea["recorrido_cerrado"]:
        raise HTTPException(409, "El recorrido está cerrado y no se puede modificar.")

    actual, nuevo = tarea["estado"], datos.estado
    corregir = actual == nuevo == "hecha" and datos.fecha is not None
    if nuevo == actual and not corregir:
        raise HTTPException(409, f"La tarea ya está {actual}.")
    if not corregir and nuevo not in CAMBIOS_PERMITIDOS[actual]:
        raise HTTPException(
            409,
            f"No se puede pasar de «{actual}» a «{nuevo}».".replace("_", " "),
        )

    protegidas = leer_tareas_con_documentos_pendientes(conexion, tarea["asignacion_id"])
    recorrido = leer_recorrido(conexion, tarea["asignacion_id"])
    if nuevo == "hecha" and not corregir:
        comprobar_bloqueante(recorrido, tarea_id)

    fecha = datos.fecha or tarea["hoy"]
    if corregir and tarea["tipo"] == "subir":
        entrega = conexion.execute(
            "SELECT max(subido_en::date) AS fecha FROM documento"
            " WHERE tarea_cliente_id = %s AND estado = 'aceptado'",
            (tarea_id,),
        ).fetchone()["fecha"]
        if entrega is None:
            raise HTTPException(409, "La tarea no tiene un documento aceptado.")
        if fecha < entrega:
            raise HTTPException(
                422,
                f"La fecha no puede ser anterior a la entrega del documento ({entrega:%d/%m/%Y}).",
            )
    # Omitir conserva el inicio, para recuperarlo si se deshace.
    inicio, fin, registro = tarea["fecha_inicio"], None, None
    if nuevo == "hecha":
        inicio = inicio or inicio_al_adelantarse(tarea, recorrido)
        fin = fecha
        registro = tarea["fecha_registro"] if corregir else tarea["ahora"]
    elif nuevo == "omitida" and actual == "en_curso":
        # Se guarda el día en que se omite: es cuando empieza lo siguiente.
        fin = fecha
    elif datos.fecha:
        raise HTTPException(422, "Este cambio no lleva fecha.")

    if fecha > tarea["hoy"]:
        raise HTTPException(422, "La fecha no puede ser futura.")
    if fin and inicio and fin < inicio:
        raise HTTPException(
            422,
            f"La fecha no puede ser anterior al {inicio:%d/%m/%Y}, "
            "cuando empezó el paso.",
        )
    if nuevo == "pendiente" and inicio:
        # Al deshacer vuelve a estar en curso; si no le toca, recolocar_recorrido
        # la deja pendiente. Si lo anterior se terminó después, empieza ese día.
        nuevo = "en_curso"
        if tarea["orden_fase"] is not None:
            inicio = max(inicio, calcular_inicio(tarea, recorrido))

    movidas = mover_siguientes(recorrido, tarea_id, fin) if corregir else []
    for movida in movidas:
        validar_inicio_documental(conexion, movida)
        conexion.execute(
            "UPDATE tarea_cliente SET fecha_inicio = %s WHERE id = %s",
            (movida["fecha_inicio"], movida["id"]),
        )
    conexion.execute(
        """
        UPDATE tarea_cliente
        SET estado = %s, fecha_inicio = %s, fecha_fin = %s, fecha_registro = %s
        WHERE id = %s
        """,
        (nuevo, inicio, fin, registro, tarea_id),
    )
    validar_tareas_protegidas(
        protegidas,
        leer_tareas_con_documentos_pendientes(conexion, tarea["asignacion_id"]),
    )
    recolocar_recorrido(conexion, tarea["asignacion_id"])
    validar_tareas_protegidas(
        protegidas,
        leer_tareas_con_documentos_pendientes(conexion, tarea["asignacion_id"]),
        permitir_inicio=True,
    )

    actualizada = conexion.execute(
        "SELECT id, estado, fecha_inicio, fecha_fin, fecha_registro "
        "FROM tarea_cliente WHERE id = %s",
        (tarea_id,),
    ).fetchone()
    # Deshacer un bloqueante no toca las posteriores ya hechas: solo avisa de ellas.
    afectadas = []
    if nuevo != "hecha" and actual in ("hecha", "omitida"):
        afectadas = buscar_afectadas(recorrido, tarea_id)
    return TareaActualizada(**actualizada, posteriores_afectadas=afectadas)
