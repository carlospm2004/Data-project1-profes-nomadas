"""API de fases y pasos: los bloques con los que se montan los recorridos.

Una fase es un bloque de pasos en orden y se puede usar en varios perfiles,
así que cambiarla la cambia en todos. Las tablas son fase, paso, hito,
perfil_fase y tarea_cliente (ver docs/modelo-de-datos/diccionario.md).

Al editar, añadir o quitar un paso que ya tienen clientas, el admin elige
cuáles reciben el cambio; las demás siguen con lo que tenían (ver versiones.py).
Solo salen los pasos de la plantilla: las copias y los retirados, no.
Una fase que lleva algún perfil, o con pasos en recorridos, devuelve 409.
"""

from typing import Annotated, Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field

from app.db import obtener_conexion
from app.versiones import (
    ClientaAfectada,
    Destinatarias,
    PasoQuitado,
    asignaciones_con_el_paso,
    borrar_copias_sin_tareas,
    clientas_con_el_paso,
    clientas_de_la_fase,
    dar_paso_nuevo,
    elegidas,
    asignaciones_de_la_fase,
    con_error_de_referencia,
    guardar_version_anterior,
    numerar,
    orden_completo,
    recolocar_asignaciones,
)

router = APIRouter(tags=["fases"])

Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]
TipoPaso = Literal["ver", "subir", "marcar"]
DependeDe = Literal["profe", "equipo", "externo"]
Dias = Annotated[int, Field(gt=0, le=3650)]

COLUMNAS_FASE = """
    fase.id, fase.nombre, fase.descripcion, fase.pais_id, pais.nombre AS pais,
    (SELECT count(*) FROM paso
     WHERE paso.fase_id = fase.id AND paso.retirado_en IS NULL) AS total_pasos,
    (SELECT count(*) FROM perfil_fase pf WHERE pf.fase_id = fase.id) AS total_perfiles
"""

COLUMNAS_PASO = """
    paso.id, paso.fase_id, paso.orden, paso.nombre, paso.tipo, paso.depende_de,
    paso.bloqueante, paso.dias_esperados, paso.tiempos_visibles,
    paso.contenido_id, contenido.titulo AS contenido,
    paso.hito_id, hito.nombre AS hito,
    (SELECT count(*) FROM tarea_cliente t JOIN paso v ON v.id = t.paso_id
     WHERE v.id = paso.id OR v.version_de = paso.id) AS tareas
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
    tiempos_visibles: bool  # si la profe ve los tiempos; el admin los ve siempre
    contenido_id: int | None
    contenido: str | None  # su título
    hito_id: int | None
    hito: str | None
    tareas: int  # cuántas clientas lo tienen en su recorrido, con esta versión u otra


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


class PasoNuevo(Destinatarias):
    nombre: str
    tipo: TipoPaso
    depende_de: DependeDe
    bloqueante: bool = False
    dias_esperados: Dias | None = None
    tiempos_visibles: bool = False
    contenido_id: int | None = None
    hito_id: int | None = None


class PasoCambios(Destinatarias):
    nombre: str | None = None
    tipo: TipoPaso | None = None
    depende_de: DependeDe | None = None
    bloqueante: bool | None = None
    dias_esperados: Dias | None = None
    tiempos_visibles: bool | None = None
    contenido_id: int | None = None
    hito_id: int | None = None


class OrdenPasos(BaseModel):
    pasos: list[int]  # los ids de todos los pasos de la plantilla, en el orden nuevo


# Los campos de un paso que se pueden cambiar (sin «clientas», que no es del paso).
COLUMNAS_EDITABLES = [c for c in PasoCambios.model_fields if c != "clientas"]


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
    for obligatoria in ("tipo", "depende_de", "bloqueante", "tiempos_visibles"):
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


def buscar_paso_de_plantilla(conexion: psycopg.Connection, paso_id: int) -> dict:
    paso = buscar_paso(conexion, paso_id)
    retirado = conexion.execute(
        "SELECT retirado_en IS NOT NULL AS si FROM paso WHERE id = %s", (paso_id,)
    ).fetchone()["si"]
    if retirado:
        raise error(
            status.HTTP_409_CONFLICT,
            "Este paso ya no está en la plantilla: solo lo conservan algunas clientas.",
        )
    return paso


def ids_de_pasos(conexion: psycopg.Connection, fase_id: int) -> list[int]:
    """Los pasos de la plantilla de la fase, en orden."""
    filas = conexion.execute(
        "SELECT id FROM paso WHERE fase_id = %s AND retirado_en IS NULL ORDER BY orden",
        (fase_id,),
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
            WHERE paso.fase_id = %s AND paso.retirado_en IS NULL
            ORDER BY paso.orden""",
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
    # Primero las copias, que apuntan a su original.
    conexion.execute(
        "DELETE FROM paso WHERE fase_id = %s AND version_de IS NOT NULL", (fase_id,)
    )
    conexion.execute("DELETE FROM paso WHERE fase_id = %s", (fase_id,))
    conexion.execute("DELETE FROM fase WHERE id = %s", (fase_id,))
    conexion.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Pasos ---


@router.get("/api/fases/{fase_id}/clientas")
def clientas_para_un_paso_nuevo(
    fase_id: int, conexion: Conexion
) -> list[ClientaAfectada]:
    """A quién le puede llegar un paso nuevo de la fase: recorridos abiertos que la llevan."""
    buscar_fase(conexion, fase_id)
    return clientas_de_la_fase(conexion, fase_id)


@router.get("/api/pasos/{paso_id}/clientas")
def clientas_con_un_paso(paso_id: int, conexion: Conexion) -> list[ClientaAfectada]:
    """A quién le afecta cambiar o quitar el paso: lo tienen pendiente o en curso."""
    buscar_paso_de_plantilla(conexion, paso_id)
    return clientas_con_el_paso(conexion, paso_id)


@router.post("/api/fases/{fase_id}/pasos", status_code=status.HTTP_201_CREATED)
def crear_paso(fase_id: int, datos: PasoNuevo, conexion: Conexion) -> Paso:
    """El paso nuevo va al final de la fase y llega a las clientas elegidas."""
    with conexion.transaction():
        buscar_fase(conexion, fase_id)
        candidatas = clientas_de_la_fase(conexion, fase_id)
        reciben = elegidas(candidatas, datos)
        valores = {
            **datos.model_dump(exclude={"clientas"}),
            "nombre": validar_nombre(datos.nombre),
            "fase_id": fase_id,
        }
        # El número sigue al de todos los originales, también los retirados.
        fila = con_error_de_referencia(
            conexion,
            """INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de, bloqueante,
                                 dias_esperados, tiempos_visibles, contenido_id,
                                 hito_id)
               SELECT %(fase_id)s, coalesce(max(orden), 0) + 1, %(nombre)s, %(tipo)s,
                      %(depende_de)s, %(bloqueante)s, %(dias_esperados)s,
                      %(tiempos_visibles)s, %(contenido_id)s, %(hito_id)s
               FROM paso WHERE fase_id = %(fase_id)s AND version_de IS NULL
               RETURNING id""",
            valores,
        ).fetchone()
        dar_paso_nuevo(conexion, fila["id"], candidatas, reciben)
    return buscar_paso(conexion, fila["id"])


@router.patch("/api/pasos/{paso_id}")
def editar_paso(paso_id: int, datos: PasoCambios, conexion: Conexion) -> Paso:
    """Las clientas elegidas ven el cambio; las demás siguen con el paso de antes."""
    with conexion.transaction():
        buscar_paso_de_plantilla(conexion, paso_id)
        # FOR UPDATE también se coordina con las nuevas tareas que referencian
        # el paso: la comprobación no puede adelantarse a su inserción.
        conexion.execute("SELECT id FROM paso WHERE id = %s FOR UPDATE", (paso_id,))
        actual = buscar_paso(conexion, paso_id)
        valores = cambios(datos, COLUMNAS_EDITABLES)
        if not valores:
            return actual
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
        reciben = elegidas(clientas_con_el_paso(conexion, paso_id), datos)
        guardar_version_anterior(conexion, paso_id, reciben)
        # Los nombres de columna salen del modelo, nunca de la petición.
        asignaciones = ", ".join(f"{columna} = %({columna})s" for columna in valores)
        con_error_de_referencia(
            conexion,
            f"UPDATE paso SET {asignaciones} WHERE id = %(id)s",
            {**valores, "id": paso_id},
        )
        # Si cambia si es imprescindible, cambia qué toca en esos recorridos.
        recolocar_asignaciones(conexion, asignaciones_con_el_paso(conexion, paso_id))
    return buscar_paso(conexion, paso_id)


@router.put("/api/fases/{fase_id}/orden")
def ordenar_pasos(fase_id: int, datos: OrdenPasos, conexion: Conexion) -> Fase:
    with conexion.transaction():
        buscar_fase(conexion, fase_id)
        actuales = ids_de_pasos(conexion, fase_id)
        if sorted(datos.pasos) != sorted(actuales):
            raise error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "El orden tiene que llevar todos los pasos de la fase, una vez cada uno.",
            )
        numerar(conexion, fase_id, orden_completo(conexion, fase_id, datos.pasos))
        recolocar_asignaciones(conexion, asignaciones_de_la_fase(conexion, fase_id))
    return ver_fase(fase_id, conexion)


@router.delete("/api/pasos/{paso_id}")
def quitar_paso(
    paso_id: int, conexion: Conexion, datos: Destinatarias | None = None
) -> PasoQuitado:
    """Se les quita a las elegidas si lo tenían pendiente y sin documentos; el resto
    lo conserva.

    Si nadie lo tiene, se borra y los de detrás suben un puesto. Si alguien lo
    conserva, se retira de la plantilla y no se renumera nada: quien lo tiene seguiría
    con dos pasos con el mismo número.
    """
    with conexion.transaction():
        paso = buscar_paso_de_plantilla(conexion, paso_id)
        afectadas = clientas_con_el_paso(conexion, paso_id)
        reciben = elegidas(afectadas, datos)
        # Una tarea con algún documento (entregado por adelantado) se conserva, como
        # las que están en curso: si se borrara, el documento se quedaría sin paso.
        con_documento = {
            d["tarea_cliente_id"]
            for d in conexion.execute(
                "SELECT DISTINCT tarea_cliente_id FROM documento"
                " WHERE tarea_cliente_id = ANY(%s::int[])",
                ([a["tarea_id"] for a in afectadas],),
            ).fetchall()
        }
        quitadas = [
            a
            for a in afectadas
            if a["id"] in reciben
            and a["estado_tarea"] == "pendiente"
            and a["tarea_id"] not in con_documento
        ]
        conexion.execute(
            "DELETE FROM tarea_cliente WHERE id = ANY(%s::int[])",
            ([a["tarea_id"] for a in quitadas],),
        )
        quedan = conexion.execute(
            """SELECT count(*) AS n FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id
               WHERE p.id = %(paso)s OR p.version_de = %(paso)s""",
            {"paso": paso_id},
        ).fetchone()["n"]
        if quedan:
            conexion.execute(
                "UPDATE paso SET retirado_en = now() WHERE id = %s", (paso_id,)
            )
        else:
            borrar_copias_sin_tareas(conexion, paso_id)
            conexion.execute("DELETE FROM paso WHERE id = %s", (paso_id,))
            originales = conexion.execute(
                "SELECT id FROM paso WHERE fase_id = %s AND version_de IS NULL"
                " ORDER BY orden",
                (paso["fase_id"],),
            ).fetchall()
            numerar(conexion, paso["fase_id"], [f["id"] for f in originales])
        recolocar_asignaciones(conexion, {a["asignacion_id"] for a in quitadas})
    conservan = [a["nombre"] for a in afectadas if a not in quitadas]
    return PasoQuitado(retirado=bool(quedan), conservan=conservan)
