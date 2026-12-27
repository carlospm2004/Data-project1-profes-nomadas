"""API de fases y pasos: los bloques con los que se montan los recorridos.

Una fase es un bloque de pasos en orden y se puede usar en varios perfiles,
así que cambiarla la cambia en todos. Las tablas son fase, paso, hito,
perfil_fase y tarea_cliente (ver docs/modelo-de-datos/diccionario.md).

Lo que ya usan las clientas no se borra: un paso con tareas de clientas,
o una fase que lleva algún perfil, devuelven 409.
"""

from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field

from app.db import obtener_conexion

router = APIRouter(tags=["fases"])

Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]
TipoPaso = Literal["ver", "subir", "marcar"]
DependeDe = Literal["profe", "equipo", "externo"]
Dias = Annotated[int, Field(gt=0, le=3650)]

# Para reordenar sin chocar con la restricción UNIQUE (fase_id, orden): primero
# se apartan todos los pasos de la fase sumando esto y después se colocan.
APARTAR = 10000

COLUMNAS_FASE = """
    fase.id, fase.nombre, fase.descripcion, fase.pais_id, pais.nombre AS pais,
    (SELECT count(*) FROM paso WHERE paso.fase_id = fase.id) AS total_pasos,
    (SELECT count(*) FROM perfil_fase pf WHERE pf.fase_id = fase.id) AS total_perfiles
"""

COLUMNAS_PASO = """
    paso.id, paso.fase_id, paso.orden, paso.nombre, paso.tipo, paso.depende_de,
    paso.bloqueante, paso.dias_esperados,
    paso.contenido_id, contenido.titulo AS contenido,
    paso.hito_id, hito.nombre AS hito,
    (SELECT count(*) FROM tarea_cliente t WHERE t.paso_id = paso.id) AS tareas
"""


class FaseResumen(BaseModel):
    id: int
    nombre: str
    descripcion: str | None
    pais_id: int | None  # vacío si la fase es común a todos los países
    pais: str | None
    total_pasos: int
    total_perfiles: int  # en cuántos perfiles se usa


class Paso(BaseModel):
    id: int
    fase_id: int
    orden: int
    nombre: str
    tipo: TipoPaso
    depende_de: DependeDe
    bloqueante: bool
    dias_esperados: int | None
    contenido_id: int | None
    contenido: str | None  # su título
    hito_id: int | None
    hito: str | None
    tareas: int  # cuántas clientas lo tienen en su recorrido


class PerfilQueLaUsa(BaseModel):
    id: int
    nombre: str
    activo: bool


class Fase(FaseResumen):
    pasos: list[Paso]
    perfiles: list[PerfilQueLaUsa]


class Hito(BaseModel):
    id: int
    nombre: str
    pais: str | None


class FaseNueva(BaseModel):
    nombre: str
    descripcion: str | None = None
    pais_id: int | None = None


class FaseCambios(BaseModel):
    nombre: str | None = None
    descripcion: str | None = None
    pais_id: int | None = None


class PasoNuevo(BaseModel):
    nombre: str
    tipo: TipoPaso
    depende_de: DependeDe
    bloqueante: bool = False
    dias_esperados: Dias | None = None
    contenido_id: int | None = None
    hito_id: int | None = None


class PasoCambios(BaseModel):
    nombre: str | None = None
    tipo: TipoPaso | None = None
    depende_de: DependeDe | None = None
    bloqueante: bool | None = None
    dias_esperados: Dias | None = None
    contenido_id: int | None = None
    hito_id: int | None = None


class OrdenPasos(BaseModel):
    pasos: list[int]  # los ids de todos los pasos de la fase, en el orden nuevo


def error(codigo: int, mensaje: str) -> HTTPException:
    return HTTPException(status_code=codigo, detail=mensaje)


def validar_nombre(nombre: str | None) -> str:
    nombre = (nombre or "").strip()
    if not nombre:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "El nombre no puede estar vacío."
        )
    return nombre


def limpiar(texto: str | None) -> str | None:
    """Los textos opcionales vacíos se guardan como NULL."""
    return (texto or "").strip() or None


def cambios(datos: BaseModel, columnas: list[str]) -> dict:
    """Solo los campos que vienen en la petición (un null explícito también cuenta)."""
    valores = {c: getattr(datos, c) for c in columnas if c in datos.model_fields_set}
    if "nombre" in valores:
        valores["nombre"] = validar_nombre(valores["nombre"])
    if "descripcion" in valores:
        valores["descripcion"] = limpiar(valores["descripcion"])
    for obligatoria in ("tipo", "depende_de", "bloqueante"):
        if obligatoria in valores and valores[obligatoria] is None:
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"«{obligatoria}» no puede estar vacío.",
            )
    return valores


def ejecutar(conexion: psycopg.Connection, sql: str, parametros: dict | tuple) -> None:
    """Ejecuta un cambio y lo confirma; si apunta a algo que no existe, da 422."""
    try:
        conexion.execute(sql, parametros)
    except psycopg.errors.ForeignKeyViolation:
        conexion.rollback()
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "El país, el contenido o el hito elegido no existe.",
        ) from None
    conexion.commit()


def actualizar(
    conexion: psycopg.Connection, tabla: str, fila_id: int, valores: dict
) -> None:
    if not valores:
        return
    # Los nombres de columna salen de los modelos, nunca de la petición.
    asignaciones = ", ".join(f"{columna} = %({columna})s" for columna in valores)
    ejecutar(
        conexion,
        f"UPDATE {tabla} SET {asignaciones} WHERE id = %(id)s",
        {**valores, "id": fila_id},
    )


def buscar_fase(conexion: psycopg.Connection, fase_id: int) -> dict:
    fase = conexion.execute(
        f"SELECT {COLUMNAS_FASE} FROM fase LEFT JOIN pais ON pais.id = fase.pais_id"
        " WHERE fase.id = %s",
        (fase_id,),
    ).fetchone()
    if fase is None:
        raise error(status.HTTP_404_NOT_FOUND, "La fase no existe.")
    return fase


def buscar_paso(conexion: psycopg.Connection, paso_id: int) -> dict:
    paso = conexion.execute(
        f"""SELECT {COLUMNAS_PASO} FROM paso
            LEFT JOIN contenido ON contenido.id = paso.contenido_id
            LEFT JOIN hito ON hito.id = paso.hito_id
            WHERE paso.id = %s""",
        (paso_id,),
    ).fetchone()
    if paso is None:
        raise error(status.HTTP_404_NOT_FOUND, "El paso no existe.")
    return paso


def numerar(conexion: psycopg.Connection, fase_id: int, ids: list[int]) -> None:
    """Deja los pasos de la fase con orden 1, 2, 3… en el orden de ids."""
    conexion.execute(
        "UPDATE paso SET orden = orden + %s WHERE fase_id = %s", (APARTAR, fase_id)
    )
    conexion.execute(
        """UPDATE paso SET orden = nuevo.orden
           FROM unnest(%s::int[]) WITH ORDINALITY AS nuevo(id, orden)
           WHERE paso.id = nuevo.id""",
        (ids,),
    )


def ids_de_pasos(conexion: psycopg.Connection, fase_id: int) -> list[int]:
    filas = conexion.execute(
        "SELECT id FROM paso WHERE fase_id = %s ORDER BY orden", (fase_id,)
    ).fetchall()
    return [fila["id"] for fila in filas]


# --- Hitos (para elegirlos en los pasos) ---


@router.get("/api/hitos")
def listar_hitos(conexion: Conexion) -> list[Hito]:
    return conexion.execute(
        """SELECT hito.id, hito.nombre, pais.nombre AS pais
           FROM hito LEFT JOIN pais ON pais.id = hito.pais_id
           ORDER BY hito.orden, pais.nombre NULLS FIRST"""
    ).fetchall()


# --- Fases ---


@router.get("/api/fases")
def listar_fases(conexion: Conexion) -> list[FaseResumen]:
    """Primero las comunes a todos los países; después, por país y nombre."""
    return conexion.execute(
        f"""SELECT {COLUMNAS_FASE} FROM fase LEFT JOIN pais ON pais.id = fase.pais_id
            ORDER BY pais.nombre NULLS FIRST, fase.nombre"""
    ).fetchall()


@router.get("/api/fases/{fase_id}")
def ver_fase(fase_id: int, conexion: Conexion) -> Fase:
    fase = buscar_fase(conexion, fase_id)
    pasos = conexion.execute(
        f"""SELECT {COLUMNAS_PASO} FROM paso
            LEFT JOIN contenido ON contenido.id = paso.contenido_id
            LEFT JOIN hito ON hito.id = paso.hito_id
            WHERE paso.fase_id = %s ORDER BY paso.orden""",
        (fase_id,),
    ).fetchall()
    perfiles = conexion.execute(
        """SELECT perfil.id, perfil.nombre, perfil.activo
           FROM perfil_fase JOIN perfil ON perfil.id = perfil_fase.perfil_id
           WHERE perfil_fase.fase_id = %s ORDER BY perfil.nombre""",
        (fase_id,),
    ).fetchall()
    return {**fase, "pasos": pasos, "perfiles": perfiles}


@router.post("/api/fases", status_code=status.HTTP_201_CREATED)
def crear_fase(datos: FaseNueva, conexion: Conexion) -> Fase:
    try:
        fila = conexion.execute(
            "INSERT INTO fase (nombre, descripcion, pais_id) VALUES (%s, %s, %s) RETURNING id",
            (validar_nombre(datos.nombre), limpiar(datos.descripcion), datos.pais_id),
        ).fetchone()
    except psycopg.errors.ForeignKeyViolation:
        conexion.rollback()
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "El país elegido no existe."
        ) from None
    conexion.commit()
    return ver_fase(fila["id"], conexion)


@router.patch("/api/fases/{fase_id}")
def editar_fase(fase_id: int, datos: FaseCambios, conexion: Conexion) -> Fase:
    buscar_fase(conexion, fase_id)
    valores = cambios(datos, ["nombre", "descripcion", "pais_id"])
    if valores.get("pais_id") is not None:
        # La misma regla que en los perfiles: una fase de país solo puede ir
        # en perfiles a ese país. Pasarla a común (sin país) siempre vale.
        otros_destinos = conexion.execute(
            """SELECT perfil.nombre FROM perfil_fase
               JOIN perfil ON perfil.id = perfil_fase.perfil_id
               WHERE perfil_fase.fase_id = %s AND perfil.pais_destino_id <> %s
               ORDER BY perfil.nombre""",
            (fase_id, valores["pais_id"]),
        ).fetchall()
        if otros_destinos:
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "No se puede cambiar el país: la usan perfiles a otro destino ("
                + ", ".join(f["nombre"] for f in otros_destinos)
                + "). Quítala de ellos o déjala común.",
            )
    actualizar(conexion, "fase", fase_id, valores)
    return ver_fase(fase_id, conexion)


@router.delete("/api/fases/{fase_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar_fase(fase_id: int, conexion: Conexion) -> Response:
    fase = buscar_fase(conexion, fase_id)
    if fase["total_perfiles"]:
        raise error(
            status.HTTP_409_CONFLICT,
            f"No se puede borrar: la usan {fase['total_perfiles']} perfil(es). "
            "Quítala de ellos antes.",
        )
    con_tareas = conexion.execute(
        "SELECT count(*) AS n FROM tarea_cliente t JOIN paso ON paso.id = t.paso_id"
        " WHERE paso.fase_id = %s",
        (fase_id,),
    ).fetchone()["n"]
    if con_tareas:
        raise error(
            status.HTTP_409_CONFLICT,
            "No se puede borrar: algunos de sus pasos están en el recorrido de clientas.",
        )
    conexion.execute("DELETE FROM paso WHERE fase_id = %s", (fase_id,))
    conexion.execute("DELETE FROM fase WHERE id = %s", (fase_id,))
    conexion.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Pasos ---


@router.post("/api/fases/{fase_id}/pasos", status_code=status.HTTP_201_CREATED)
def crear_paso(fase_id: int, datos: PasoNuevo, conexion: Conexion) -> Paso:
    """El paso nuevo va al final de la fase."""
    buscar_fase(conexion, fase_id)
    valores = {
        **datos.model_dump(),
        "nombre": validar_nombre(datos.nombre),
        "fase_id": fase_id,
    }
    try:
        fila = conexion.execute(
            """INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de, bloqueante,
                                 dias_esperados, contenido_id, hito_id)
               SELECT %(fase_id)s, coalesce(max(orden), 0) + 1, %(nombre)s, %(tipo)s,
                      %(depende_de)s, %(bloqueante)s, %(dias_esperados)s,
                      %(contenido_id)s, %(hito_id)s
               FROM paso WHERE fase_id = %(fase_id)s
               RETURNING id""",
            valores,
        ).fetchone()
    except psycopg.errors.ForeignKeyViolation:
        conexion.rollback()
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "El contenido o el hito elegido no existe.",
        ) from None
    conexion.commit()
    return buscar_paso(conexion, fila["id"])


@router.patch("/api/pasos/{paso_id}")
def editar_paso(paso_id: int, datos: PasoCambios, conexion: Conexion) -> Paso:
    try:
        with conexion.transaction():
            # FOR UPDATE también se coordina con las nuevas tareas que referencian
            # el paso: la comprobación no puede adelantarse a su inserción.
            conexion.execute("SELECT id FROM paso WHERE id = %s FOR UPDATE", (paso_id,))
            actual = buscar_paso(conexion, paso_id)
            valores = cambios(datos, list(PasoCambios.model_fields))
            tipo = valores.get("tipo", actual["tipo"])
            if (
                tipo != actual["tipo"]
                and "subir" in (actual["tipo"], tipo)
                and actual["tareas"]
            ):
                raise error(
                    status.HTTP_409_CONFLICT,
                    "No se puede cambiar desde o hacia subir un paso con tareas asignadas.",
                )
            if valores:
                # Las columnas proceden del modelo, nunca de nombres de la petición.
                asignaciones = ", ".join(
                    f"{columna} = %({columna})s" for columna in valores
                )
                conexion.execute(
                    f"UPDATE paso SET {asignaciones} WHERE id = %(id)s",
                    valores | {"id": paso_id},
                )
            return buscar_paso(conexion, paso_id)
    except psycopg.errors.ForeignKeyViolation:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "El país, el contenido o el hito elegido no existe.",
        ) from None


@router.put("/api/fases/{fase_id}/orden")
def ordenar_pasos(fase_id: int, datos: OrdenPasos, conexion: Conexion) -> Fase:
    buscar_fase(conexion, fase_id)
    actuales = ids_de_pasos(conexion, fase_id)
    if sorted(datos.pasos) != sorted(actuales):
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "El orden tiene que llevar todos los pasos de la fase, una vez cada uno.",
        )
    numerar(conexion, fase_id, datos.pasos)
    conexion.commit()
    return ver_fase(fase_id, conexion)


@router.delete("/api/pasos/{paso_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar_paso(paso_id: int, conexion: Conexion) -> Response:
    """Los pasos que iban detrás suben un puesto."""
    paso = buscar_paso(conexion, paso_id)
    if paso["tareas"]:
        raise error(
            status.HTTP_409_CONFLICT,
            f"No se puede borrar: {paso['tareas']} clienta(s) lo tienen en su recorrido.",
        )
    conexion.execute("DELETE FROM paso WHERE id = %s", (paso_id,))
    numerar(conexion, paso["fase_id"], ids_de_pasos(conexion, paso["fase_id"]))
    conexion.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
