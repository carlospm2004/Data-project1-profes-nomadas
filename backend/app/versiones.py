"""Versiones de un paso: qué pasa con las clientas que ya lo tienen al cambiarlo.

El admin elige qué clientas reciben el cambio (discusión #71). Las demás siguen con
lo que tenían: su tarea pasa a apuntar a una copia del paso antiguo, que no está en
la plantilla (paso.version_de y paso.retirado_en). Como cada tarea sigue apuntando
a un paso, el recorrido, las tareas y el progreso funcionan igual.

Siempre:
- Las tareas hechas u omitidas y las de recorridos cerrados no cambian nunca.
- Las asignaciones nuevas cogen la plantilla, es decir, la última versión.
- Solo se pregunta por quien tiene el paso pendiente o en curso en un recorrido abierto.
"""

import psycopg
from fastapi import HTTPException, status
from pydantic import BaseModel

from app.tareas import recolocar_recorrido

# Para reordenar sin chocar con la restricción paso_orden_unico: primero
# se apartan todos los pasos de la fase sumando esto y después se colocan.
APARTAR = 10000

# Columnas que se copian al guardar la versión anterior de un paso.
COLUMNAS_COPIA = (
    "fase_id, orden, nombre, tipo, contenido_id, hito_id, depende_de, bloqueante,"
    " dias_esperados, tiempos_visibles"
)


class Destinatarias(BaseModel):
    """Las clientas que reciben el cambio. Si alguna tiene el paso, hay que mandarla,
    aunque sea una lista vacía, para que nadie cambie un recorrido sin querer."""

    clientas: list[int] | None = None


class ClientaAfectada(BaseModel):
    id: int
    nombre: str
    estado_tarea: str | None  # pendiente o en_curso; vacío si aún no tiene el paso
    version_anterior: bool  # si sigue con una versión anterior del paso


class PasoQuitado(BaseModel):
    retirado: bool  # se ha retirado en vez de borrarse, porque aún lo tienen clientas
    conservan: list[str]  # quiénes lo conservan


def error(codigo: int, mensaje: str) -> HTTPException:
    return HTTPException(status_code=codigo, detail=mensaje)


def clientas_con_el_paso(conexion: psycopg.Connection, paso_id: int) -> list[dict]:
    """Quien tiene el paso, o una copia suya, pendiente o en curso en un recorrido abierto."""
    return conexion.execute(
        """
        SELECT c.id, coalesce(trim(cc.nombre || ' ' || coalesce(cc.apellidos, '')),
                              'Clienta ' || c.id) AS nombre,
               t.estado AS estado_tarea, t.paso_id <> %(paso)s AS version_anterior,
               t.id AS tarea_id, t.paso_id, a.id AS asignacion_id
        FROM tarea_cliente t
        JOIN paso p ON p.id = t.paso_id
        JOIN asignacion a ON a.id = t.asignacion_id AND a.fecha_fin IS NULL
        JOIN cliente c ON c.id = a.cliente_id
        LEFT JOIN cliente_contacto cc ON cc.cliente_id = c.id
        WHERE (p.id = %(paso)s OR p.version_de = %(paso)s)
          AND t.estado IN ('pendiente', 'en_curso')
        ORDER BY nombre, c.id
        """,
        {"paso": paso_id},
    ).fetchall()


def clientas_de_la_fase(conexion: psycopg.Connection, fase_id: int) -> list[dict]:
    """Quien tiene un recorrido abierto con esta fase: le puede llegar un paso nuevo."""
    return conexion.execute(
        """
        SELECT c.id, coalesce(trim(cc.nombre || ' ' || coalesce(cc.apellidos, '')),
                              'Clienta ' || c.id) AS nombre,
               NULL AS estado_tarea, false AS version_anterior, a.id AS asignacion_id
        FROM asignacion a
        JOIN perfil_fase pf ON pf.perfil_id = a.perfil_id AND pf.fase_id = %s
        JOIN cliente c ON c.id = a.cliente_id
        LEFT JOIN cliente_contacto cc ON cc.cliente_id = c.id
        WHERE a.fecha_fin IS NULL
        ORDER BY nombre, c.id
        """,
        (fase_id,),
    ).fetchall()


def elegidas(afectadas: list[dict], datos: Destinatarias | None) -> set[int]:
    """Comprueba la elección: obligatoria si hay afectadas, y solo entre ellas."""
    if not afectadas:
        return set()
    if datos is None or datos.clientas is None:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Lo tienen {len(afectadas)} clienta(s): elige cuáles reciben el cambio,"
            " aunque no sea ninguna.",
        )
    validas = {a["id"] for a in afectadas}
    sobran = set(datos.clientas) - validas
    if sobran:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Alguna de las clientas elegidas no tiene este paso en un recorrido abierto.",
        )
    return set(datos.clientas)


def copiar_paso(conexion: psycopg.Connection, paso_id: int) -> int:
    """Guarda una copia del paso tal como está, fuera de la plantilla. version_de apunta
    siempre al original. Las preguntas frecuentes no se copian: se usan las del original."""
    return conexion.execute(
        f"""
        INSERT INTO paso ({COLUMNAS_COPIA}, version_de, retirado_en)
        SELECT {COLUMNAS_COPIA}, coalesce(version_de, id), now()
        FROM paso WHERE id = %s
        RETURNING id
        """,
        (paso_id,),
    ).fetchone()["id"]


def guardar_version_anterior(
    conexion: psycopg.Connection, paso_id: int, reciben: set[int]
) -> None:
    """Antes de editar el paso: las tareas que no reciben el cambio pasan a una copia.

    Son las hechas u omitidas, las de recorridos cerrados y las de quien no lo
    recibe. Las elegidas que seguían con una versión anterior vuelven a la actual.
    """
    quedan = conexion.execute(
        """
        SELECT t.id FROM tarea_cliente t
        JOIN asignacion a ON a.id = t.asignacion_id
        WHERE t.paso_id = %s
          AND (t.estado IN ('hecha', 'omitida') OR a.fecha_fin IS NOT NULL
               OR NOT a.cliente_id = ANY(%s::int[]))
        """,
        (paso_id, list(reciben)),
    ).fetchall()
    if quedan:
        copia = copiar_paso(conexion, paso_id)
        conexion.execute(
            "UPDATE tarea_cliente SET paso_id = %s WHERE id = ANY(%s)",
            (copia, [t["id"] for t in quedan]),
        )
    conexion.execute(
        """
        UPDATE tarea_cliente t SET paso_id = %(paso)s
        FROM paso p, asignacion a
        WHERE p.id = t.paso_id AND p.version_de = %(paso)s
          AND a.id = t.asignacion_id AND a.fecha_fin IS NULL
          AND t.estado IN ('pendiente', 'en_curso')
          AND a.cliente_id = ANY(%(reciben)s::int[])
        """,
        {"paso": paso_id, "reciben": list(reciben)},
    )
    borrar_copias_sin_tareas(conexion, paso_id)


def borrar_copias_sin_tareas(conexion: psycopg.Connection, paso_id: int) -> None:
    """Borra las copias del paso que ya no tiene nadie.

    Pasa cuando las que seguían con una versión anterior vuelven a la actual. Si no
    se borraran, contarían como uso de su contenido e impedirían borrar el original.
    """
    conexion.execute(
        """
        DELETE FROM paso c
        WHERE c.version_de = %s
          AND NOT EXISTS (SELECT 1 FROM tarea_cliente t WHERE t.paso_id = c.id)
        """,
        (paso_id,),
    )


def borrar_paso(conexion: psycopg.Connection, paso_id: int, fase_id: int) -> None:
    """Borra un paso que no tiene nadie, con sus copias. Los de detrás suben un puesto."""
    borrar_copias_sin_tareas(conexion, paso_id)
    conexion.execute("DELETE FROM paso WHERE id = %s", (paso_id,))
    originales = conexion.execute(
        "SELECT id FROM paso WHERE fase_id = %s AND version_de IS NULL ORDER BY orden",
        (fase_id,),
    ).fetchall()
    numerar(conexion, fase_id, [f["id"] for f in originales])


def borrar_recorrido(conexion: psycopg.Connection, asignacion_id: int) -> None:
    """Borra una asignación con sus tareas, y los pasos fuera de la plantilla que ya
    no tiene nadie: las copias y los retirados. Si se quedaran, contarían como uso de
    su contenido, y no se podría borrar.
    """
    # Se reservan los pasos: si se borran a la vez los dos últimos recorridos que tienen
    # uno, el segundo espera y ve que ya no lo tiene nadie.
    originales = conexion.execute(
        """
        SELECT id, fase_id, retirado_en IS NOT NULL AS retirado FROM paso
        WHERE id IN (
            SELECT coalesce(p.version_de, p.id) FROM tarea_cliente t
            JOIN paso p ON p.id = t.paso_id
            WHERE t.asignacion_id = %s AND p.retirado_en IS NOT NULL
        )
        ORDER BY id FOR UPDATE
        """,
        (asignacion_id,),
    ).fetchall()
    # Sus tareas se borran con ella.
    conexion.execute("DELETE FROM asignacion WHERE id = %s", (asignacion_id,))
    for paso in originales:
        if paso["retirado"] and not lo_tiene_alguien(conexion, paso["id"]):
            borrar_paso(conexion, paso["id"], paso["fase_id"])
        else:
            borrar_copias_sin_tareas(conexion, paso["id"])


def lo_tiene_alguien(conexion: psycopg.Connection, paso_id: int) -> bool:
    """Si el paso o alguna copia suya está en algún recorrido, abierto o cerrado."""
    return conexion.execute(
        """
        SELECT EXISTS (
            SELECT 1 FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id
            WHERE p.id = %(paso)s OR p.version_de = %(paso)s
        ) AS alguien
        """,
        {"paso": paso_id},
    ).fetchone()["alguien"]


def dar_paso_nuevo(
    conexion: psycopg.Connection,
    paso_id: int,
    candidatas: list[dict],
    reciben: set[int],
) -> None:
    """Crea la tarea del paso nuevo a las elegidas.

    Si ya habían terminado lo anterior, empieza hoy y no el día en que acabaron: si
    no, nacería con retraso. Vuelven atrás a hacerlo (discusión #71).
    """
    for candidata in candidatas:
        if candidata["id"] not in reciben:
            continue
        tarea_id = conexion.execute(
            "INSERT INTO tarea_cliente (asignacion_id, paso_id) VALUES (%s, %s)"
            " RETURNING id",
            (candidata["asignacion_id"], paso_id),
        ).fetchone()["id"]
        recolocar_recorrido(conexion, candidata["asignacion_id"])
        conexion.execute(
            "UPDATE tarea_cliente SET fecha_inicio = greatest(fecha_inicio, current_date)"
            " WHERE id = %s AND estado = 'en_curso'",
            (tarea_id,),
        )


def recolocar_asignaciones(
    conexion: psycopg.Connection, asignaciones: set[int]
) -> None:
    for asignacion_id in sorted(asignaciones):
        recolocar_recorrido(conexion, asignacion_id)


def asignaciones_con_el_paso(conexion: psycopg.Connection, paso_id: int) -> set[int]:
    """Los recorridos abiertos que tienen el paso o una copia suya."""
    filas = conexion.execute(
        """
        SELECT DISTINCT t.asignacion_id AS id FROM tarea_cliente t
        JOIN paso p ON p.id = t.paso_id
        JOIN asignacion a ON a.id = t.asignacion_id AND a.fecha_fin IS NULL
        WHERE p.id = %(paso)s OR p.version_de = %(paso)s
        """,
        {"paso": paso_id},
    ).fetchall()
    return {f["id"] for f in filas}


def orden_completo(
    conexion: psycopg.Connection, fase_id: int, nuevo_orden: list[int]
) -> list[int]:
    """Los pasos originales de la fase en el orden nuevo, con los retirados en su sitio.

    nuevo_orden son los de la plantilla, que ocupan los huecos libres. Los retirados
    conservan su posición, así que nadie acaba con dos pasos con el mismo número.
    """
    originales = conexion.execute(
        "SELECT id, retirado_en IS NOT NULL AS retirado FROM paso"
        " WHERE fase_id = %s AND version_de IS NULL ORDER BY orden",
        (fase_id,),
    ).fetchall()
    pendientes = iter(nuevo_orden)
    return [next(pendientes) if not p["retirado"] else p["id"] for p in originales]


def numerar(conexion: psycopg.Connection, fase_id: int, ids: list[int]) -> None:
    """Deja los pasos originales de la fase con orden 1, 2, 3… en el orden de ids.

    Las copias se mueven con su original, para que quien las tiene siga en orden.
    """
    conexion.execute(
        "UPDATE paso SET orden = orden + %s WHERE fase_id = %s", (APARTAR, fase_id)
    )
    conexion.execute(
        """UPDATE paso SET orden = nuevo.orden
           FROM unnest(%s::int[]) WITH ORDINALITY AS nuevo(id, orden)
           WHERE paso.id = nuevo.id""",
        (ids,),
    )
    conexion.execute(
        """UPDATE paso AS copia SET orden = original.orden
           FROM paso AS original
           WHERE copia.version_de = original.id AND copia.fase_id = %s""",
        (fase_id,),
    )


def asignaciones_de_la_fase(conexion: psycopg.Connection, fase_id: int) -> set[int]:
    filas = conexion.execute(
        """SELECT DISTINCT t.asignacion_id AS id FROM tarea_cliente t
           JOIN paso p ON p.id = t.paso_id
           JOIN asignacion a ON a.id = t.asignacion_id AND a.fecha_fin IS NULL
           WHERE p.fase_id = %s""",
        (fase_id,),
    ).fetchall()
    return {f["id"] for f in filas}


def con_error_de_referencia(conexion: psycopg.Connection, sql: str, valores: dict):
    try:
        return conexion.execute(sql, valores)
    except psycopg.errors.ForeignKeyViolation:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "El contenido o el hito elegido no existe.",
        ) from None
