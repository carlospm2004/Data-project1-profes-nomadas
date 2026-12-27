"""Ficha de una clienta: alta, consulta y edición, y la lista del equipo.

Los datos personales van en cliente_contacto y el resto en cliente. Se guardan en
la misma transacción: o todo o nada. El estado se cambia en estados.py.
"""

import re
from datetime import date
from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.db import obtener_conexion

router = APIRouter(tags=["clientas"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]

EMAIL_VALIDO = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")

DE_CONTACTO = ("nombre", "apellidos", "email", "telefono")
OBLIGATORIOS = (
    "nombre",
    "apellidos",
    "email",
    "programa_id",
    "pais_origen_id",
    "pais_destino_id",
    "fecha_alta",
)
# Con estos se elige el perfil, así que no cambian mientras tenga uno.
DEL_PERFIL = ("programa_id", "pais_origen_id", "pais_destino_id")


def no_vacio(texto: str) -> str:
    texto = texto.strip()
    if not texto:
        raise ValueError("no puede estar vacío")
    return texto


def email_valido(texto: str) -> str:
    texto = texto.strip()
    if not EMAIL_VALIDO.fullmatch(texto):
        raise ValueError("no es un email válido")
    return texto


Texto = Annotated[str, AfterValidator(no_vacio)]
Email = Annotated[str, AfterValidator(email_valido)]
# Un texto opcional en blanco se guarda como vacío.
Opcional = Annotated[str | None, AfterValidator(lambda t: (t or "").strip() or None)]
IdCatalogo = Annotated[int, Field(gt=0, le=32767)]
NivelIngles = Literal["A1", "A2", "B1", "B2", "C1", "C2"]


class FichaNueva(BaseModel):
    # Un campo que no existe da error en vez de ignorarse: por ejemplo, el estado,
    # que no se cambia aquí.
    model_config = ConfigDict(extra="forbid")

    nombre: Texto
    apellidos: Texto
    email: Email
    telefono: Opcional = None
    programa_id: IdCatalogo
    pais_origen_id: IdCatalogo
    pais_destino_id: IdCatalogo
    responsable_id: int | None = None
    nivel_ingles: NivelIngles | None = None
    titulacion: Opcional = None
    objetivo: Opcional = None
    fecha_alta: date | None = None  # si no llega, es hoy
    fecha_prevista_salida: date | None = None


class FichaCambios(BaseModel):
    """Solo cambia lo que viene en la petición. Con null se vacía un opcional."""

    model_config = ConfigDict(extra="forbid")

    nombre: Texto | None = None
    apellidos: Texto | None = None
    email: Email | None = None
    telefono: Opcional = None
    programa_id: IdCatalogo | None = None
    pais_origen_id: IdCatalogo | None = None
    pais_destino_id: IdCatalogo | None = None
    responsable_id: int | None = None
    nivel_ingles: NivelIngles | None = None
    titulacion: Opcional = None
    objetivo: Opcional = None
    fecha_alta: date | None = None
    fecha_prevista_salida: date | None = None


class Ficha(BaseModel):
    id: int
    # Vacíos si está de baja: sus datos personales se borran.
    nombre: str | None
    apellidos: str | None
    email: str | None
    telefono: str | None
    estado: Literal["activa", "pausada", "colocada", "baja"]
    estado_desde: date  # el día real del último cambio
    programa_id: int
    programa: str
    pais_origen_id: int
    origen: str
    pais_destino_id: int
    destino: str
    responsable_id: int | None
    responsable: str | None
    nivel_ingles: NivelIngles | None
    titulacion: str | None
    objetivo: str | None
    fecha_alta: date
    fecha_prevista_salida: date | None
    perfil: str | None  # el que tiene asignado ahora


class PersonaEquipo(BaseModel):
    id: int
    nombre: str


@router.get("/api/equipo")
def listar_equipo(conexion: Conexion) -> list[PersonaEquipo]:
    """Quién puede ser responsable de una clienta."""
    return conexion.execute(
        "SELECT id, nombre FROM usuario WHERE rol = 'admin' AND activo ORDER BY nombre"
    ).fetchall()


def leer_ficha(conexion: psycopg.Connection, cliente_id: int) -> Ficha:
    fila = conexion.execute(
        """
        SELECT c.id, cc.nombre, cc.apellidos, cc.email, cc.telefono, c.estado,
               coalesce(
                   (SELECT ce.fecha FROM cambio_estado ce WHERE ce.cliente_id = c.id
                    ORDER BY ce.fecha DESC, ce.id DESC LIMIT 1),
                   c.fecha_alta
               ) AS estado_desde,
               c.programa_id, p.nombre AS programa,
               c.pais_origen_id, po.nombre AS origen,
               c.pais_destino_id, pd.nombre AS destino,
               c.responsable_id, u.nombre AS responsable,
               c.nivel_ingles, c.titulacion, c.objetivo,
               c.fecha_alta, c.fecha_prevista_salida, pf.nombre AS perfil
        FROM cliente c
        JOIN programa p ON p.id = c.programa_id
        JOIN pais po ON po.id = c.pais_origen_id
        JOIN pais pd ON pd.id = c.pais_destino_id
        LEFT JOIN cliente_contacto cc ON cc.cliente_id = c.id
        LEFT JOIN usuario u ON u.id = c.responsable_id
        LEFT JOIN asignacion a ON a.cliente_id = c.id AND a.fecha_fin IS NULL
        LEFT JOIN perfil pf ON pf.id = a.perfil_id
        WHERE c.id = %s
        """,
        (cliente_id,),
    ).fetchone()
    if not fila:
        raise HTTPException(404, "No se encontró la clienta.")
    return Ficha(**fila)


def validar_responsable(conexion: psycopg.Connection, usuario_id: int | None) -> None:
    if usuario_id is None:
        return
    es_del_equipo = conexion.execute(
        "SELECT 1 FROM usuario WHERE id = %s AND rol = 'admin' AND activo",
        (usuario_id,),
    ).fetchone()
    if not es_del_equipo:
        raise HTTPException(422, "La responsable tiene que ser una persona del equipo.")


def leer_hoy(conexion: psycopg.Connection) -> date:
    return conexion.execute("SELECT current_date AS hoy").fetchone()["hoy"]


def email_repetido() -> HTTPException:
    return HTTPException(409, "Ya hay una clienta con ese email.")


def catalogo_no_existe() -> HTTPException:
    return HTTPException(422, "El programa o el país elegido no existe.")


@router.post("/api/clientas", status_code=status.HTTP_201_CREATED)
def crear_clienta(datos: FichaNueva, conexion: Conexion) -> Ficha:
    """Empieza activa y sin perfil: se le asigna después."""
    try:
        with conexion.transaction():
            hoy = leer_hoy(conexion)
            valores = datos.model_dump()
            valores["fecha_alta"] = datos.fecha_alta or hoy
            if valores["fecha_alta"] > hoy:
                raise HTTPException(422, "La fecha de alta no puede ser futura.")
            validar_responsable(conexion, datos.responsable_id)

            valores["id"] = conexion.execute(
                """
                INSERT INTO cliente (
                    programa_id, pais_origen_id, pais_destino_id, responsable_id,
                    nivel_ingles, titulacion, objetivo, fecha_alta, fecha_prevista_salida
                ) VALUES (
                    %(programa_id)s, %(pais_origen_id)s, %(pais_destino_id)s,
                    %(responsable_id)s, %(nivel_ingles)s, %(titulacion)s, %(objetivo)s,
                    %(fecha_alta)s, %(fecha_prevista_salida)s
                ) RETURNING id
                """,
                valores,
            ).fetchone()["id"]
            conexion.execute(
                "INSERT INTO cliente_contacto (cliente_id, nombre, apellidos, email, telefono)"
                " VALUES (%(id)s, %(nombre)s, %(apellidos)s, %(email)s, %(telefono)s)",
                valores,
            )
            conexion.execute(
                "INSERT INTO cambio_estado (cliente_id, estado, fecha)"
                " VALUES (%(id)s, 'activa', %(fecha_alta)s)",
                valores,
            )
            return leer_ficha(conexion, valores["id"])
    except psycopg.errors.UniqueViolation:
        raise email_repetido() from None
    except psycopg.errors.ForeignKeyViolation:
        raise catalogo_no_existe() from None


@router.get("/api/clientas/{cliente_id}")
def ver_clienta(cliente_id: int, conexion: Conexion) -> Ficha:
    return leer_ficha(conexion, cliente_id)


def comprobar_datos_del_perfil(
    conexion: psycopg.Connection, clienta: dict, valores: dict
) -> None:
    """Una colocada también cuenta: si vuelve a activa, recupera su recorrido."""
    if all(valores.get(c, clienta[c]) == clienta[c] for c in DEL_PERFIL):
        return
    con_perfil = conexion.execute(
        "SELECT 1 FROM asignacion WHERE cliente_id = %s AND (fecha_fin IS NULL OR %s)",
        (clienta["id"], clienta["estado"] == "colocada"),
    ).fetchone()
    if con_perfil:
        raise HTTPException(
            409,
            "El programa, el origen y el destino no se pueden cambiar mientras "
            "tenga un perfil asignado.",
        )


def mover_alta(conexion: psycopg.Connection, clienta: dict, nueva: date) -> None:
    """Cambia la fecha de alta también en su historial, donde es el primer cambio."""
    if nueva > leer_hoy(conexion):
        raise HTTPException(422, "La fecha de alta no puede ser futura.")
    cambios = conexion.execute(
        "SELECT id, fecha FROM cambio_estado WHERE cliente_id = %s ORDER BY fecha, id",
        (clienta["id"],),
    ).fetchall()
    inicio = conexion.execute(
        "SELECT min(fecha_inicio) AS dia FROM asignacion WHERE cliente_id = %s",
        (clienta["id"],),
    ).fetchone()["dia"]
    if inicio and nueva > inicio:
        raise HTTPException(
            422,
            f"La fecha de alta no puede ser posterior al {inicio:%d/%m/%Y}, "
            "cuando empezó su recorrido.",
        )
    if len(cambios) > 1 and nueva > cambios[1]["fecha"]:
        raise HTTPException(
            422,
            f"La fecha de alta no puede ser posterior al {cambios[1]['fecha']:%d/%m/%Y}, "
            "cuando cambió de estado.",
        )
    if cambios:
        conexion.execute(
            "UPDATE cambio_estado SET fecha = %s WHERE id = %s",
            (nueva, cambios[0]["id"]),
        )


@router.patch("/api/clientas/{cliente_id}")
def editar_clienta(cliente_id: int, datos: FichaCambios, conexion: Conexion) -> Ficha:
    valores = datos.model_dump(include=datos.model_fields_set)
    for campo in OBLIGATORIOS:
        if campo in valores and valores[campo] is None:
            raise HTTPException(422, f"«{campo}» no puede estar vacío.")
    try:
        with conexion.transaction():
            # Se reserva la clienta: nadie puede asignarle un perfil, cambiarle el
            # estado ni darla de baja hasta que terminemos.
            clienta = conexion.execute(
                "SELECT id, estado, programa_id, pais_origen_id, pais_destino_id,"
                " responsable_id, fecha_alta FROM cliente WHERE id = %s FOR UPDATE",
                (cliente_id,),
            ).fetchone()
            if not clienta:
                raise HTTPException(404, "No se encontró la clienta.")
            if clienta["estado"] == "baja":
                raise HTTPException(
                    409, "La clienta está de baja y su ficha no se puede modificar."
                )
            comprobar_datos_del_perfil(conexion, clienta, valores)
            # Si la que tiene ya no está activa, se puede guardar el resto de la ficha.
            if valores.get("responsable_id") != clienta["responsable_id"]:
                validar_responsable(conexion, valores.get("responsable_id"))
            if (
                valores.get("fecha_alta", clienta["fecha_alta"])
                != clienta["fecha_alta"]
            ):
                mover_alta(conexion, clienta, valores["fecha_alta"])

            for tabla, clave, campos in (
                (
                    "cliente_contacto",
                    "cliente_id",
                    [c for c in valores if c in DE_CONTACTO],
                ),
                ("cliente", "id", [c for c in valores if c not in DE_CONTACTO]),
            ):
                if campos:
                    # Los nombres de columna salen del modelo, nunca de la petición.
                    cambios = ", ".join(f"{c} = %({c})s" for c in campos)
                    conexion.execute(
                        f"UPDATE {tabla} SET {cambios} WHERE {clave} = %(id)s",
                        {**valores, "id": cliente_id},
                    )
            return leer_ficha(conexion, cliente_id)
    except psycopg.errors.UniqueViolation:
        raise email_repetido() from None
    except psycopg.errors.ForeignKeyViolation:
        raise catalogo_no_existe() from None
