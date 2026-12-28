"""API de preguntas frecuentes: las generales y las de cada paso.

El admin las crea, edita, ordena, oculta y borra; la profe solo recibe las visibles.
La tabla es `faq` (ver docs/modelo-de-datos/diccionario.md).

Las preguntas son siempre del paso original, nunca de una copia (paso.version_de):
así, un cambio les llega a todas, tengan la versión del paso que tengan.
"""

from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.db import obtener_conexion

router = APIRouter(tags=["preguntas"])

Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]

# La posición se cuenta al leer, así que no tiene huecos aunque se borre una pregunta.
CONSULTA = """
    SELECT * FROM (
        SELECT q.id, q.pregunta, q.respuesta, q.activa, q.paso_id,
               p.nombre AS paso, f.nombre AS fase,
               p.retirado_en IS NOT NULL AS paso_retirado,
               p.orden AS orden_paso,
               row_number() OVER (PARTITION BY q.paso_id ORDER BY q.orden, q.id) AS orden
        FROM faq q
        LEFT JOIN paso p ON p.id = q.paso_id
        LEFT JOIN fase f ON f.id = p.fase_id
        WHERE p.version_de IS NULL
    ) AS preguntas
"""


class PreguntaFrecuente(BaseModel):
    id: int
    pregunta: str
    respuesta: str
    activa: bool  # si la ven las profes
    paso_id: int | None  # vacío si es general
    paso: str | None  # su nombre
    fase: str | None
    paso_retirado: bool  # ya no está en la plantilla, pero alguna clienta lo conserva
    orden: int  # su posición entre las generales o entre las de su paso: 1, 2, 3…


class PreguntaNueva(BaseModel):
    pregunta: str
    respuesta: str
    activa: bool = True
    paso_id: int | None = None
    orden: int | None = Field(None, ge=1)  # sin él, la última


class PreguntaCambios(BaseModel):
    pregunta: str | None = None
    respuesta: str | None = None
    activa: bool | None = None
    paso_id: int | None = None  # un null explícito la hace general
    orden: int | None = Field(None, ge=1)


class PasoElegible(BaseModel):
    id: int
    nombre: str
    fase_id: int
    fase: str


class PreguntaDeClienta(BaseModel):
    id: int
    pregunta: str
    respuesta: str
    paso: str | None  # vacío si es general


def error(codigo: int, mensaje: str) -> HTTPException:
    return HTTPException(status_code=codigo, detail=mensaje)


def validar_texto(texto: str | None, campo: str) -> str:
    texto = (texto or "").strip()
    if not texto:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"La {campo} no puede estar vacía."
        )
    return texto


def validar_paso(conexion: psycopg.Connection, paso_id: int | None) -> None:
    """Solo se pueden añadir preguntas a los pasos de la plantilla."""
    if paso_id is None:
        return
    # FOR KEY SHARE: nadie puede borrar el paso hasta que la pregunta esté guardada.
    paso = conexion.execute(
        "SELECT id FROM paso WHERE id = %s AND retirado_en IS NULL FOR KEY SHARE",
        (paso_id,),
    ).fetchone()
    if paso is None:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "El paso elegido no existe o ya no está en la plantilla.",
        )


def buscar(conexion: psycopg.Connection, pregunta_id: int) -> dict:
    fila = conexion.execute(f"{CONSULTA} WHERE id = %s", (pregunta_id,)).fetchone()
    if fila is None:
        raise error(status.HTTP_404_NOT_FOUND, "La pregunta no existe.")
    return fila


def colocar(conexion: psycopg.Connection, pregunta_id: int, orden: int | None) -> None:
    """Pone la pregunta en esa posición de su grupo y numera las demás 1, 2, 3…

    Sin orden, o si es mayor que el número de preguntas, queda la última.
    """
    filas = conexion.execute(
        """
        SELECT id FROM faq
        WHERE paso_id IS NOT DISTINCT FROM (SELECT paso_id FROM faq WHERE id = %(id)s)
          AND id <> %(id)s
        ORDER BY orden, id
        """,
        {"id": pregunta_id},
    ).fetchall()
    ids = [fila["id"] for fila in filas]
    ids.insert(len(ids) if orden is None else orden - 1, pregunta_id)
    conexion.execute(
        """
        UPDATE faq SET orden = nuevo.orden
        FROM unnest(%s::int[]) WITH ORDINALITY AS nuevo(id, orden)
        WHERE faq.id = nuevo.id
        """,
        (ids,),
    )


# --- Panel del admin ---


@router.get("/api/preguntas")
def listar_preguntas(conexion: Conexion) -> list[PreguntaFrecuente]:
    """Todas, también las ocultas: primero las generales y después, por fase y paso."""
    return conexion.execute(
        f"{CONSULTA} ORDER BY paso_id IS NOT NULL, fase, orden_paso, paso_id, orden"
    ).fetchall()


@router.get("/api/preguntas/pasos")
def pasos_para_elegir(conexion: Conexion) -> list[PasoElegible]:
    """Los pasos de la plantilla, a los que se les puede añadir una pregunta."""
    return conexion.execute(
        """
        SELECT p.id, p.nombre, f.id AS fase_id, f.nombre AS fase
        FROM paso p JOIN fase f ON f.id = p.fase_id
        WHERE p.retirado_en IS NULL
        ORDER BY f.nombre, f.id, p.orden
        """
    ).fetchall()


@router.post("/api/preguntas", status_code=status.HTTP_201_CREATED)
def crear_pregunta(datos: PreguntaNueva, conexion: Conexion) -> PreguntaFrecuente:
    valores = {
        "pregunta": validar_texto(datos.pregunta, "pregunta"),
        "respuesta": validar_texto(datos.respuesta, "respuesta"),
        "activa": datos.activa,
        "paso_id": datos.paso_id,
    }
    with conexion.transaction():
        validar_paso(conexion, datos.paso_id)
        pregunta_id = conexion.execute(
            "INSERT INTO faq (pregunta, respuesta, activa, paso_id)"
            " VALUES (%(pregunta)s, %(respuesta)s, %(activa)s, %(paso_id)s) RETURNING id",
            valores,
        ).fetchone()["id"]
        colocar(conexion, pregunta_id, datos.orden)
    return buscar(conexion, pregunta_id)


@router.patch("/api/preguntas/{pregunta_id}")
def editar_pregunta(
    pregunta_id: int, datos: PreguntaCambios, conexion: Conexion
) -> PreguntaFrecuente:
    """Cambia solo lo que se envía. Al pasarla a otro sitio sin orden, queda la última."""
    with conexion.transaction():
        actual = buscar(conexion, pregunta_id)
        valores = {c: actual[c] for c in ("pregunta", "respuesta", "activa", "paso_id")}
        valores |= datos.model_dump(include=datos.model_fields_set & valores.keys())
        valores["pregunta"] = validar_texto(valores["pregunta"], "pregunta")
        valores["respuesta"] = validar_texto(valores["respuesta"], "respuesta")
        if valores["activa"] is None:
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "«activa» no puede estar vacío."
            )
        cambia_de_sitio = valores["paso_id"] != actual["paso_id"]
        if cambia_de_sitio:
            validar_paso(conexion, valores["paso_id"])
        conexion.execute(
            "UPDATE faq SET pregunta = %(pregunta)s, respuesta = %(respuesta)s,"
            " activa = %(activa)s, paso_id = %(paso_id)s WHERE id = %(id)s",
            {**valores, "id": pregunta_id},
        )
        if cambia_de_sitio or datos.orden is not None:
            colocar(conexion, pregunta_id, datos.orden)
    return buscar(conexion, pregunta_id)


@router.delete("/api/preguntas/{pregunta_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar_pregunta(pregunta_id: int, conexion: Conexion) -> None:
    buscar(conexion, pregunta_id)
    conexion.execute("DELETE FROM faq WHERE id = %s", (pregunta_id,))
    conexion.commit()


# --- Portal de la profe ---


@router.get("/api/clientas/{cliente_id}/preguntas")
def preguntas_de_una_clienta(
    cliente_id: int, conexion: Conexion
) -> list[PreguntaDeClienta]:
    """Las visibles: primero las generales y después las de su recorrido, en su orden.

    El recorrido es el abierto o, si no hay, el último cerrado, como al verlo.
    """
    if not conexion.execute(
        "SELECT 1 FROM cliente WHERE id = %s", (cliente_id,)
    ).fetchone():
        raise error(status.HTTP_404_NOT_FOUND, "No se encontró la clienta.")
    return conexion.execute(
        """
        WITH recorrido AS (
            SELECT id, perfil_id FROM asignacion WHERE cliente_id = %s
            ORDER BY fecha_fin DESC NULLS FIRST, id DESC LIMIT 1
        ), pasos AS (
            SELECT coalesce(p.version_de, p.id) AS id, p.nombre,
                   row_number() OVER (ORDER BY pf.orden, p.fase_id, p.orden) AS posicion
            FROM recorrido r
            JOIN tarea_cliente t ON t.asignacion_id = r.id
            JOIN paso p ON p.id = t.paso_id
            LEFT JOIN perfil_fase pf
                ON pf.fase_id = p.fase_id AND pf.perfil_id = r.perfil_id
        )
        SELECT q.id, q.pregunta, q.respuesta, pasos.nombre AS paso
        FROM faq q LEFT JOIN pasos ON pasos.id = q.paso_id
        WHERE q.activa AND (q.paso_id IS NULL OR pasos.id IS NOT NULL)
        ORDER BY pasos.posicion NULLS FIRST, q.orden, q.id
        """,
        (cliente_id,),
    ).fetchall()
