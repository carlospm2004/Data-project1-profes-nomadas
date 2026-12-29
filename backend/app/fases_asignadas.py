"""Las fases de cada clienta: qué pasa con ellas al cambiar las de su perfil (#81).

Cada recorrido tiene su propia lista de fases (asignacion_fase), que empieza siendo la
del perfil. Al añadir o quitar una fase del perfil, el admin elige qué clientas reciben
el cambio; las demás siguen con las fases que tenían.

Siempre:
- Los recorridos cerrados no cambian.
- De una fase que se quita solo se van los pasos pendientes y sin documentos.
- El orden nuevo les llega a todas las que tienen el recorrido abierto.
"""

import psycopg
from fastapi import HTTPException
from pydantic import BaseModel, Field

from app.versiones import borrar_pasos_sin_tareas, recolocar_asignaciones


class ClientaDeUnaFase(BaseModel):
    id: int
    nombre: str
    pasos_que_cambian: int  # los que se le quitarían o se le añadirían
    pasos_que_conserva: int  # los que ya tiene de la fase y se quedan como están


class DestinatariasDeFase(BaseModel):
    """Quién recibe una fase añadida, o a quién se le quita."""

    fase_id: int = Field(gt=0)
    clientas: list[int]


NOMBRE = """coalesce(trim(cc.nombre || ' ' || coalesce(cc.apellidos, '')),
                     'Clienta ' || c.id)"""


def clientas_al_quitar(
    conexion: psycopg.Connection, perfil_id: int, fase_id: int
) -> list[dict]:
    """Quien tiene en la fase algún paso que se le puede quitar.

    Los hechos, los omitidos, los que están en curso y los que tienen algún documento
    se conservan. A quien solo le quedan de esos no le cambia nada: no sale.
    """
    return conexion.execute(
        f"""
        SELECT c.id, {NOMBRE} AS nombre, a.id AS asignacion_id,
               count(*) FILTER (WHERE se_quita) AS pasos_que_cambian,
               count(*) FILTER (WHERE NOT se_quita) AS pasos_que_conserva,
               array_agg(t.id) FILTER (WHERE se_quita) AS tareas
        FROM asignacion a
        JOIN tarea_cliente t ON t.asignacion_id = a.id
        JOIN paso p ON p.id = t.paso_id AND p.fase_id = %s
        CROSS JOIN LATERAL (
            SELECT t.estado = 'pendiente' AND NOT EXISTS (
                SELECT 1 FROM documento d WHERE d.tarea_cliente_id = t.id
            ) AS se_quita
        ) AS s
        JOIN cliente c ON c.id = a.cliente_id
        LEFT JOIN cliente_contacto cc ON cc.cliente_id = c.id
        WHERE a.perfil_id = %s AND a.fecha_fin IS NULL
        GROUP BY c.id, cc.cliente_id, a.id
        HAVING bool_or(se_quita)
        ORDER BY nombre, c.id
        """,
        (fase_id, perfil_id),
    ).fetchall()


def clientas_al_anadir(
    conexion: psycopg.Connection, perfil_id: int, fase_id: int
) -> list[dict]:
    """Quien no tiene la fase, o la conserva a medias porque antes se quitó del perfil."""
    return conexion.execute(
        f"""
        SELECT c.id, {NOMBRE} AS nombre, a.id AS asignacion_id,
               cardinality(faltan.pasos) AS pasos_que_cambian,
               (SELECT count(*) FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id
                WHERE t.asignacion_id = a.id AND p.fase_id = %(fase)s)
                   AS pasos_que_conserva,
               faltan.pasos
        FROM asignacion a
        CROSS JOIN LATERAL (
            SELECT array(
                SELECT p.id FROM paso p
                WHERE p.fase_id = %(fase)s AND p.retirado_en IS NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM tarea_cliente t JOIN paso suyo ON suyo.id = t.paso_id
                      WHERE t.asignacion_id = a.id
                        AND coalesce(suyo.version_de, suyo.id) = p.id
                  )
                ORDER BY p.orden
            ) AS pasos
        ) AS faltan
        JOIN cliente c ON c.id = a.cliente_id
        LEFT JOIN cliente_contacto cc ON cc.cliente_id = c.id
        WHERE a.perfil_id = %(perfil)s AND a.fecha_fin IS NULL
          AND (cardinality(faltan.pasos) > 0 OR NOT EXISTS (
              SELECT 1 FROM asignacion_fase af
              WHERE af.asignacion_id = a.id AND af.fase_id = %(fase)s
          ))
        ORDER BY nombre, c.id
        """,
        {"perfil": perfil_id, "fase": fase_id},
    ).fetchall()


def leer_fases_del_perfil(
    conexion: psycopg.Connection, perfil_id: int
) -> dict[int, int]:
    """El orden de cada fase del perfil, por su id."""
    filas = conexion.execute(
        "SELECT fase_id, orden FROM perfil_fase WHERE perfil_id = %s", (perfil_id,)
    ).fetchall()
    return {f["fase_id"]: f["orden"] for f in filas}


def elegidas(
    conexion: psycopg.Connection,
    fase_id: int,
    afectadas: list[dict],
    eleccion: list[int] | None,
) -> list[dict]:
    """Las afectadas que reciben el cambio. Si hay alguna, elegir es obligatorio."""
    if eleccion is None:
        if not afectadas:
            return []
        fase = conexion.execute(
            "SELECT nombre FROM fase WHERE id = %s", (fase_id,)
        ).fetchone()["nombre"]
        raise HTTPException(
            422,
            f"El cambio de la fase «{fase}» afecta a {len(afectadas)} clienta(s): elige"
            " cuáles lo reciben, aunque no sea ninguna.",
        )
    if set(eleccion) - {a["id"] for a in afectadas}:
        raise HTTPException(
            422,
            "A alguna de las clientas elegidas ya no le afecta el cambio de fases.",
        )
    return [a for a in afectadas if a["id"] in eleccion]


def ordenar_fases(suyas: dict[int, int], perfil: dict[int, int]) -> dict[int, int]:
    """El orden de las fases que ya tenía una clienta y de las del perfil nuevo.

    Las que están en el perfil llevan su orden. Las que ella conserva y el perfil ya no
    lleva van justo detrás de la que tenían delante, o en paralelo con la misma que
    antes: así no empiezan a coincidir con otra al renumerar el perfil.
    """
    claves = {fase: (orden, 0) for fase, orden in perfil.items()}
    comunes = [fase for fase in suyas if fase in perfil]
    for fase, orden in suyas.items():
        if fase in perfil:
            continue
        previas = [suyas[otra] for otra in comunes if suyas[otra] <= orden]
        if not previas:
            claves[fase] = (0, orden)
            continue
        cercana = max(previas)
        detras_de = max(perfil[otra] for otra in comunes if suyas[otra] == cercana)
        claves[fase] = (detras_de, 0 if cercana == orden else orden)
    puestos = {clave: n for n, clave in enumerate(sorted(set(claves.values())), 1)}
    return {fase: puestos[clave] for fase, clave in claves.items()}


def cambiar_fases(
    conexion: psycopg.Connection,
    perfil_id: int,
    nuevas: dict[int, int],
    elecciones: list[DestinatariasDeFase],
) -> None:
    """Cambia las fases del perfil (id → orden) y se las aplica a quien corresponda.

    Hay que tener reservado el perfil, para que no se le asigne a nadie mientras tanto.
    """
    antes = leer_fases_del_perfil(conexion, perfil_id)
    quitadas = [f for f in antes if f not in nuevas]
    anadidas = [f for f in nuevas if f not in antes]
    por_fase = {e.fase_id: e.clientas for e in elecciones}
    if len(por_fase) != len(elecciones) or set(por_fase) - {*quitadas, *anadidas}:
        raise HTTPException(
            422, "Solo se eligen clientas, una vez, para cada fase añadida o quitada."
        )

    # Marcar un paso o entregar un documento también reserva la asignación.
    abiertas = conexion.execute(
        "SELECT id FROM asignacion WHERE perfil_id = %s AND fecha_fin IS NULL"
        " ORDER BY id FOR UPDATE",
        (perfil_id,),
    ).fetchall()
    ids = [a["id"] for a in abiertas]
    suyas: dict[int, dict[int, int]] = {id_: {} for id_ in ids}
    for f in conexion.execute(
        "SELECT asignacion_id, fase_id, orden FROM asignacion_fase"
        " WHERE asignacion_id = ANY(%s)",
        (ids,),
    ).fetchall():
        suyas[f["asignacion_id"]][f["fase_id"]] = f["orden"]

    for fase_id in quitadas:
        afectadas = clientas_al_quitar(conexion, perfil_id, fase_id)
        reciben = elegidas(conexion, fase_id, afectadas, por_fase.get(fase_id))
        conexion.execute(
            "DELETE FROM tarea_cliente WHERE id = ANY(%s::int[])",
            ([tarea for r in reciben for tarea in r["tareas"]],),
        )
        if reciben:
            borrar_pasos_sin_tareas(conexion, fase_id)
    # A quien no le queda ningún paso de una fase quitada, tampoco le queda la fase.
    conexion.execute(
        """
        DELETE FROM asignacion_fase af
        WHERE af.asignacion_id = ANY(%s::int[]) AND af.fase_id = ANY(%s::int[])
          AND NOT EXISTS (
              SELECT 1 FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id
              WHERE t.asignacion_id = af.asignacion_id AND p.fase_id = af.fase_id
          )
        """,
        (ids, quitadas),
    )

    tareas_nuevas: list[int] = []
    for fase_id in anadidas:
        afectadas = clientas_al_anadir(conexion, perfil_id, fase_id)
        for r in elegidas(conexion, fase_id, afectadas, por_fase.get(fase_id)):
            conexion.execute(
                "INSERT INTO asignacion_fase (asignacion_id, fase_id, orden)"
                " VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                (r["asignacion_id"], fase_id, nuevas[fase_id]),
            )
            tareas = conexion.execute(
                "INSERT INTO tarea_cliente (asignacion_id, paso_id)"
                " SELECT %s, unnest(%s::int[]) RETURNING id",
                (r["asignacion_id"], r["pasos"]),
            ).fetchall()
            tareas_nuevas += [t["id"] for t in tareas]

    conexion.execute("DELETE FROM perfil_fase WHERE perfil_id = %s", (perfil_id,))
    for fase_id, orden in nuevas.items():
        conexion.execute(
            "INSERT INTO perfil_fase (perfil_id, fase_id, orden) VALUES (%s, %s, %s)",
            (perfil_id, fase_id, orden),
        )
    for asignacion_id, tenia in suyas.items():
        filas = conexion.execute(
            "SELECT fase_id FROM asignacion_fase WHERE asignacion_id = %s",
            (asignacion_id,),
        ).fetchall()
        tiene = {f["fase_id"] for f in filas}
        orden = ordenar_fases(
            {fase: n for fase, n in tenia.items() if fase in tiene},
            {fase: n for fase, n in nuevas.items() if fase in tiene},
        )
        conexion.execute(
            """
            UPDATE asignacion_fase af SET orden = nuevo.orden
            FROM unnest(%s::int[], %s::int[]) AS nuevo (fase_id, orden)
            WHERE af.asignacion_id = %s AND af.fase_id = nuevo.fase_id
            """,
            (list(orden), list(orden.values()), asignacion_id),
        )
    recolocar_asignaciones(conexion, set(ids))
    # Lo añadido empieza hoy aunque lo anterior acabara hace tiempo, como los pasos
    # nuevos: si no, nacería con retraso.
    conexion.execute(
        "UPDATE tarea_cliente SET fecha_inicio = greatest(fecha_inicio, current_date)"
        " WHERE id = ANY(%s::int[]) AND estado = 'en_curso'",
        (tareas_nuevas,),
    )


def copiar_fases_del_perfil(conexion: psycopg.Connection, asignacion_id: int) -> None:
    """Un recorrido nuevo empieza con las fases que tiene ahora su perfil."""
    conexion.execute(
        """
        INSERT INTO asignacion_fase (asignacion_id, fase_id, orden)
        SELECT a.id, pf.fase_id, pf.orden
        FROM asignacion a JOIN perfil_fase pf ON pf.perfil_id = a.perfil_id
        WHERE a.id = %s
        """,
        (asignacion_id,),
    )
