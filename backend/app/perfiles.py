"""API de perfiles: los recorridos completos, una lista de fases en orden.

Cada perfil es para un programa (crèche, primaria…) y un viaje de un país a
otro. Dos fases con el mismo número de orden van en paralelo. Un perfil que
ya han tenido clientas no se borra: se desactiva (activo = false) para que no
se asigne más. Las tablas son perfil, perfil_fase, fase, programa y asignacion
(ver docs/modelo-de-datos/diccionario.md).

Al añadir o quitar una fase de un perfil que ya tienen clientas, el admin elige cuáles
reciben el cambio; las demás siguen con las que tenían (ver fases_asignadas.py).
"""

from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field

from app.db import obtener_conexion
from app.fases_asignadas import (
    ClientaDeUnaFase,
    DestinatariasDeFase,
    cambiar_fases,
    clientas_al_anadir,
    clientas_al_quitar,
    leer_fases_del_perfil,
)

router = APIRouter(tags=["perfiles"])

Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]

COLUMNAS = """
    perfil.id, perfil.nombre, perfil.descripcion, perfil.activo,
    perfil.programa_id, programa.nombre AS programa,
    perfil.pais_origen_id, origen.nombre AS origen,
    perfil.pais_destino_id, destino.nombre AS destino,
    (SELECT count(*) FROM perfil_fase pf WHERE pf.perfil_id = perfil.id) AS total_fases,
    (SELECT count(*) FROM asignacion a
     WHERE a.perfil_id = perfil.id AND a.fecha_fin IS NULL) AS clientas_activas
"""

DESDE = """
    FROM perfil
    JOIN programa ON programa.id = perfil.programa_id
    JOIN pais AS origen ON origen.id = perfil.pais_origen_id
    JOIN pais AS destino ON destino.id = perfil.pais_destino_id
"""


class Programa(BaseModel):
    id: int
    nombre: str


class PerfilResumen(BaseModel):
    id: int
    nombre: str
    descripcion: str | None
    activo: bool
    programa_id: int
    programa: str
    pais_origen_id: int
    origen: str
    pais_destino_id: int
    destino: str
    total_fases: int
    clientas_activas: int  # con este perfil asignado ahora


class FaseDelPerfil(BaseModel):
    id: int
    nombre: str
    pais: str | None
    orden: int  # las fases paralelas comparten número
    total_pasos: int


class Perfil(PerfilResumen):
    fases: list[FaseDelPerfil]


class FaseElegida(BaseModel):
    fase_id: int
    orden: Annotated[int, Field(gt=0, le=100)]


class PerfilNuevo(BaseModel):
    nombre: str
    descripcion: str | None = None
    programa_id: int
    pais_origen_id: int
    pais_destino_id: int
    fases: list[FaseElegida] = []


class PerfilCambios(BaseModel):
    nombre: str | None = None
    descripcion: str | None = None
    programa_id: int | None = None
    pais_origen_id: int | None = None
    pais_destino_id: int | None = None
    activo: bool | None = None
    fases: list[FaseElegida] | None = None  # si viene, sustituye a las que tiene
    # Quién recibe cada fase añadida o quitada. Obligatorio en las que afecten a
    # alguna clienta, aunque sea con una lista vacía.
    clientas_por_fase: list[DestinatariasDeFase] = []


def error(codigo: int, mensaje: str) -> HTTPException:
    return HTTPException(status_code=codigo, detail=mensaje)


def validar_nombre(nombre: str | None) -> str:
    nombre = (nombre or "").strip()
    if not nombre:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "El nombre no puede estar vacío."
        )
    return nombre


def buscar(conexion: psycopg.Connection, perfil_id: int) -> dict:
    perfil = conexion.execute(
        f"SELECT {COLUMNAS} {DESDE} WHERE perfil.id = %s", (perfil_id,)
    ).fetchone()
    if perfil is None:
        raise error(status.HTTP_404_NOT_FOUND, "El perfil no existe.")
    return perfil


def validar_fases(
    conexion: psycopg.Connection, fases: list[FaseElegida], destino_id: int
) -> None:
    """Cada fase una sola vez, que exista y que sea común o del país de destino."""
    ids = [fase.fase_id for fase in fases]
    if len(ids) != len(set(ids)):
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Una fase no puede ir dos veces."
        )
    if not ids:
        return
    encontradas = conexion.execute(
        "SELECT id, nombre, pais_id FROM fase WHERE id = ANY(%s)", (ids,)
    ).fetchall()
    if len(encontradas) != len(ids):
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Alguna de las fases no existe."
        )
    de_otro_pais = [
        f["nombre"] for f in encontradas if f["pais_id"] not in (None, destino_id)
    ]
    if de_otro_pais:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Estas fases son de otro país de destino: " + ", ".join(de_otro_pais) + ".",
        )


def pais_o_programa_no_existe(conexion: psycopg.Connection) -> HTTPException:
    conexion.rollback()
    return error(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        "El programa o el país elegido no existe.",
    )


@router.get("/api/programas")
def listar_programas(conexion: Conexion) -> list[Programa]:
    return conexion.execute("SELECT id, nombre FROM programa ORDER BY id").fetchall()


@router.get("/api/perfiles")
def listar_perfiles(conexion: Conexion) -> list[PerfilResumen]:
    """Primero los activos; después, por nombre."""
    return conexion.execute(
        f"SELECT {COLUMNAS} {DESDE} ORDER BY perfil.activo DESC, perfil.nombre"
    ).fetchall()


@router.get("/api/perfiles/{perfil_id}")
def ver_perfil(perfil_id: int, conexion: Conexion) -> Perfil:
    perfil = buscar(conexion, perfil_id)
    fases = conexion.execute(
        """SELECT fase.id, fase.nombre, pais.nombre AS pais, pf.orden,
                  (SELECT count(*) FROM paso WHERE paso.fase_id = fase.id
                   AND paso.retirado_en IS NULL) AS total_pasos
           FROM perfil_fase pf
           JOIN fase ON fase.id = pf.fase_id
           LEFT JOIN pais ON pais.id = fase.pais_id
           WHERE pf.perfil_id = %s
           ORDER BY pf.orden, fase.nombre""",
        (perfil_id,),
    ).fetchall()
    return {**perfil, "fases": fases}


@router.post("/api/perfiles", status_code=status.HTTP_201_CREATED)
def crear_perfil(datos: PerfilNuevo, conexion: Conexion) -> Perfil:
    nombre = validar_nombre(datos.nombre)
    validar_fases(conexion, datos.fases, datos.pais_destino_id)
    try:
        fila = conexion.execute(
            """INSERT INTO perfil (nombre, descripcion, programa_id, pais_origen_id, pais_destino_id)
               VALUES (%s, %s, %s, %s, %s) RETURNING id""",
            (
                nombre,
                (datos.descripcion or "").strip() or None,
                datos.programa_id,
                datos.pais_origen_id,
                datos.pais_destino_id,
            ),
        ).fetchone()
    except psycopg.errors.ForeignKeyViolation:
        raise pais_o_programa_no_existe(conexion) from None
    cambiar_fases(conexion, fila["id"], {f.fase_id: f.orden for f in datos.fases}, [])
    conexion.commit()
    return ver_perfil(fila["id"], conexion)


@router.get("/api/perfiles/{perfil_id}/fases/{fase_id}/clientas")
def clientas_de_un_cambio_de_fase(
    perfil_id: int, fase_id: int, conexion: Conexion
) -> list[ClientaDeUnaFase]:
    """A quién preguntar: si el perfil lleva la fase, al quitarla; si no, al añadirla."""
    buscar(conexion, perfil_id)
    if not conexion.execute("SELECT 1 FROM fase WHERE id = %s", (fase_id,)).fetchone():
        raise error(status.HTTP_404_NOT_FOUND, "La fase no existe.")
    if fase_id in leer_fases_del_perfil(conexion, perfil_id):
        return clientas_al_quitar(conexion, perfil_id, fase_id)
    return clientas_al_anadir(conexion, perfil_id, fase_id)


@router.patch("/api/perfiles/{perfil_id}")
def editar_perfil(perfil_id: int, datos: PerfilCambios, conexion: Conexion) -> Perfil:
    """Solo cambia lo que viene en la petición, todo a la vez.

    Para desactivarlo: {"activo": false}. Si vienen "fases", sustituyen a las
    que tiene; tienen que valer para el destino con el que queda el perfil. Las
    clientas de «clientas_por_fase» reciben las fases añadidas o quitadas.
    """
    # Mientras se cambia no se le puede asignar a nadie, que lo reserva para leerlo.
    conexion.execute("SELECT id FROM perfil WHERE id = %s FOR UPDATE", (perfil_id,))
    actual = buscar(conexion, perfil_id)
    columnas = [
        c for c in PerfilCambios.model_fields if c not in ("fases", "clientas_por_fase")
    ]
    valores = {c: getattr(datos, c) for c in columnas if c in datos.model_fields_set}
    if "nombre" in valores:
        valores["nombre"] = validar_nombre(valores["nombre"])
    if "descripcion" in valores:
        valores["descripcion"] = (valores["descripcion"] or "").strip() or None
    vacios = [c for c, v in valores.items() if v is None and c != "descripcion"]
    if "fases" in datos.model_fields_set and datos.fases is None:
        vacios.append("fases")
    if vacios:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"«{vacios[0]}» no puede estar vacío.",
        )

    destino = valores.get("pais_destino_id", actual["pais_destino_id"])
    fases = datos.fases
    if fases is None:
        fases_que_valen = [
            FaseElegida(fase_id=fase_id, orden=orden)
            for fase_id, orden in leer_fases_del_perfil(conexion, perfil_id).items()
        ]
    else:
        fases_que_valen = fases
    if fases is not None or destino != actual["pais_destino_id"]:
        validar_fases(conexion, fases_que_valen, destino)

    if valores:
        # Los nombres de columna salen del modelo, nunca de la petición.
        asignaciones = ", ".join(f"{c} = %({c})s" for c in valores)
        try:
            conexion.execute(
                f"UPDATE perfil SET {asignaciones} WHERE id = %(id)s",
                {**valores, "id": perfil_id},
            )
        except psycopg.errors.ForeignKeyViolation:
            raise pais_o_programa_no_existe(conexion) from None
    if fases is not None:
        cambiar_fases(
            conexion,
            perfil_id,
            {f.fase_id: f.orden for f in fases},
            datos.clientas_por_fase,
        )
    elif datos.clientas_por_fase:
        raise error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Para elegir clientas hay que enviar también las fases.",
        )
    conexion.commit()
    return ver_perfil(perfil_id, conexion)


@router.delete("/api/perfiles/{perfil_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar_perfil(perfil_id: int, conexion: Conexion) -> Response:
    buscar(conexion, perfil_id)
    asignaciones = conexion.execute(
        "SELECT count(*) AS n FROM asignacion WHERE perfil_id = %s", (perfil_id,)
    ).fetchone()["n"]
    if asignaciones:
        raise error(
            status.HTTP_409_CONFLICT,
            f"No se puede borrar: lo han tenido {asignaciones} clienta(s). Desactívalo.",
        )
    conexion.execute(
        "DELETE FROM perfil WHERE id = %s", (perfil_id,)
    )  # perfil_fase en cascada
    conexion.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
