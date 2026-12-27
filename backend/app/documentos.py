"""Entrega y revisión de documentos del recorrido de una clienta."""

import logging
from datetime import datetime
from typing import Annotated, Literal

import psycopg
from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, model_validator
from starlette.types import Message, Receive, Scope, Send

from app import almacenamiento, ficheros
from app.db import obtener_conexion
from app.tareas import (
    CambioTarea,
    TareaActualizada,
    aplicar_cambio,
    buscar_tarea,
    comprobar_bloqueante,
    leer_recorrido,
    reservar_asignacion,
)
from app.usuarios import obtener_admin_provisional

router = APIRouter(tags=["documentos"])
Conexion = Annotated[psycopg.Connection, Depends(obtener_conexion)]
Admin = Annotated[int, Depends(obtener_admin_provisional)]
EstadoDocumento = Literal["pendiente", "aceptado", "rechazado"]
logger = logging.getLogger(__name__)

# Las respuestas de lectura nunca incluyen la clave interna del fichero.
COLUMNAS_LECTURA = """
    d.id, d.cliente_id, d.tarea_cliente_id, d.nombre_original,
    d.tipo_mime, d.tamano_bytes, d.subido_en, d.estado,
    d.comentario_revision, d.revisado_por, d.revisado_en,
    revisor.nombre AS revisor_nombre
"""


class Documento(BaseModel):
    id: int
    cliente_id: int
    tarea_cliente_id: int | None
    nombre_original: str
    tipo_mime: str
    tamano_bytes: int
    subido_en: datetime
    estado: EstadoDocumento
    comentario_revision: str | None
    revisado_por: int | None
    revisado_en: datetime | None


class DocumentoConRevision(Documento):
    revisor_nombre: str | None


class DocumentoRevisado(Documento):
    tarea: TareaActualizada | None = None


class DocumentoListado(DocumentoConRevision):
    cliente_nombre: str | None
    cliente_apellidos: str | None
    tarea_nombre: str | None
    fase_nombre: str | None
    programa: str
    pais_origen: str
    pais_destino: str
    asignacion_id: int | None
    asignacion_cerrada: bool | None


class RevisionDocumento(BaseModel):
    model_config = ConfigDict(extra="forbid")

    estado: Literal["aceptado", "rechazado"]
    comentario_revision: str | None = None

    @model_validator(mode="after")
    def validar_comentario(self):
        if self.comentario_revision and "\x00" in self.comentario_revision:
            raise ValueError("El comentario no puede contener caracteres NUL.")
        self.comentario_revision = (self.comentario_revision or "").strip() or None
        if self.estado == "rechazado" and not self.comentario_revision:
            raise ValueError("Indica el motivo del rechazo.")
        return self


class DescargaDocumento(FileResponse):
    """Descarga con apertura previa a las cabeceras y cierre garantizado.

    Se usa su apertura previa a las cabeceras y su cierre protegido frente a
    cancelaciones. No se delega la apertura al servidor mediante pathsend.
    """

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        scope = dict(scope)
        solo_cabeceras = scope["method"].upper() == "HEAD"
        scope["extensions"] = {
            clave: valor
            for clave, valor in scope.get("extensions", {}).items()
            if clave != "http.response.pathsend"
        }
        iniciada = False

        async def enviar(mensaje: Message) -> None:
            nonlocal iniciada
            if mensaje["type"] == "http.response.start":
                iniciada = True
            await send(mensaje)

        try:
            if solo_cabeceras:
                # FileResponse solo comprueba stat en HEAD. Abrir aquí evita
                # anunciar como disponible un fichero que no puede abrirse.
                # Range solo corresponde a GET: HEAD describe el fichero entero.
                scope["headers"] = [
                    (nombre, valor)
                    for nombre, valor in scope.get("headers", [])
                    if nombre.lower() not in (b"range", b"if-range")
                ]
                async with self._open_file() as (_, stat):
                    self.stat_result = stat
                    self.set_stat_headers(stat)
                    await super().__call__(scope, receive, enviar)
            else:
                await super().__call__(scope, receive, enviar)
        except OSError:
            if iniciada:
                # Tras enviar las cabeceras no se puede sustituir el estado HTTP.
                raise
            respuesta = JSONResponse(
                status_code=404,
                content={"detail": "El fichero no está disponible."},
                headers={
                    "Cache-Control": "no-store",
                    "X-Content-Type-Options": "nosniff",
                },
            )
            if solo_cabeceras:
                respuesta.body = b""
            await respuesta(scope, receive, send)


def conexion_incierta(
    conexion: psycopg.Connection, excepcion: BaseException | None = None
) -> bool:
    """Una pérdida de conexión no demuestra que PostgreSQL haya revertido COMMIT."""
    if isinstance(excepcion, (psycopg.OperationalError, psycopg.InterfaceError)):
        sqlstate = excepcion.sqlstate
        if sqlstate is None or sqlstate.startswith("08"):
            return True
    return bool(
        getattr(conexion, "closed", False)
        or getattr(conexion, "broken", False)
        or getattr(getattr(conexion, "info", None), "transaction_status", None)
        == psycopg.pq.TransactionStatus.UNKNOWN
    )


@router.post(
    "/api/tareas/{tarea_id}/documentos",
    status_code=status.HTTP_201_CREATED,
    responses={
        404: {"description": "La tarea no existe."},
        409: {
            "description": "Asignación cerrada, tarea no entregable o bloqueada, o documento pendiente o aceptado."
        },
        413: {"description": "El fichero supera el tamaño máximo configurado."},
        415: {"description": "El formato del fichero no está permitido."},
        422: {
            "description": "Petición incorrecta, nombre vacío o con NUL, o fichero vacío."
        },
    },
)
def entregar_documento(
    tarea_id: int,
    conexion: Conexion,
    fichero: Annotated[UploadFile, File()],
) -> Documento:
    """Entrega a una tarea subir pendiente o en curso, si ningún bloqueante la frena.

    La asignación debe estar abierta y la tarea no puede tener otra entrega
    pendiente de revisión. Crea un intento nuevo sin completar la tarea ni
    modificar documentos anteriores. El cliente se obtiene de la asignación.
    """
    campos = None
    try:
        with conexion.transaction():
            # Mismo bloqueo y orden que en tareas.py: coordina las entregas con
            # los cambios del recorrido. La consulta del pendiente va después
            # de adquirirlo, para ver lo que haya confirmado la entrega anterior.
            reservar_asignacion(conexion, tarea_id)
            tarea = conexion.execute(
                """
                SELECT t.estado, t.asignacion_id, p.tipo, a.cliente_id, a.fecha_fin
                FROM tarea_cliente t
                JOIN paso p ON p.id = t.paso_id
                JOIN asignacion a ON a.id = t.asignacion_id
                WHERE t.id = %s
                """,
                (tarea_id,),
            ).fetchone()
            if tarea is None:
                raise HTTPException(404, "No se encontró la tarea.")
            if tarea["fecha_fin"] is not None:
                raise HTTPException(
                    409, "El recorrido está cerrado y no admite entregas."
                )
            if tarea["tipo"] != "subir":
                raise HTTPException(
                    409, "Solo las tareas de tipo subir admiten entregas."
                )
            if tarea["estado"] not in ("pendiente", "en_curso"):
                raise HTTPException(
                    409,
                    "Solo se pueden entregar documentos a tareas pendientes o en curso.",
                )
            aceptado = conexion.execute(
                "SELECT id FROM documento"
                " WHERE tarea_cliente_id = %s AND estado = 'aceptado' LIMIT 1",
                (tarea_id,),
            ).fetchone()
            if aceptado:
                raise HTTPException(
                    409,
                    "La tarea ya tiene un documento aceptado. Contacta con el equipo por WhatsApp.",
                )
            pendiente = conexion.execute(
                "SELECT id FROM documento"
                " WHERE tarea_cliente_id = %s AND estado = 'pendiente' LIMIT 1",
                (tarea_id,),
            ).fetchone()
            if pendiente:
                raise HTTPException(
                    409, "La tarea ya tiene un documento pendiente de revisión."
                )
            comprobar_bloqueante(
                leer_recorrido(conexion, tarea["asignacion_id"]), tarea_id
            )
            if not fichero.filename or not fichero.filename.strip():
                raise HTTPException(422, "El nombre del fichero no puede estar vacío.")
            if "\x00" in fichero.filename:
                raise HTTPException(
                    422, "El nombre del fichero no puede contener caracteres NUL."
                )

            campos = ficheros.guardar_fichero(
                fichero, tipo="documento", carpeta="documentos"
            )
            fila = conexion.execute(
                """
                INSERT INTO documento
                    (cliente_id, tarea_cliente_id, ruta_bucket, nombre_original,
                     tipo_mime, tamano_bytes)
                VALUES (%(cliente_id)s, %(tarea_id)s, %(ruta_bucket)s,
                        %(nombre_original)s, %(tipo_mime)s, %(tamano_bytes)s)
                RETURNING id, cliente_id, tarea_cliente_id, nombre_original,
                          tipo_mime, tamano_bytes, subido_en, estado,
                          comentario_revision, revisado_por, revisado_en
                """,
                campos
                | {
                    "cliente_id": tarea["cliente_id"],
                    "tarea_id": tarea_id,
                    "nombre_original": fichero.filename,
                },
            ).fetchone()
            documento = Documento(**fila)
        # Una conexión perdida puede impedir que el contexto llegue a confirmar
        # sin emitir otra excepción. No se debe devolver 201 en ese caso.
        if conexion_incierta(conexion):
            raise psycopg.OperationalError("No se ha podido confirmar la entrega.")
        return documento
    except BaseException as excepcion:
        if campos is not None:
            if conexion_incierta(conexion, excepcion):
                # No registrar nombre original, comentarios, credenciales ni
                # detalles de la excepción: solo referencias técnicas para revisión.
                logger.error(
                    "Resultado de entrega desconocido; fichero conservado para revisión. "
                    "tarea_id=%s clave=%s",
                    tarea_id,
                    campos["ruta_bucket"],
                )
            else:
                almacenamiento.borrar(campos["ruta_bucket"])
        raise


@router.patch(
    "/api/documentos/{documento_id}",
    responses={
        404: {"description": "El documento no existe."},
        409: {
            "description": "Transición no permitida, recorrido cerrado, tarea incoherente o cambio incompatible con una entrega pendiente."
        },
        422: {"description": "Estado, comentario o campos de revisión incorrectos."},
        503: {"description": "El administrador provisional no está disponible."},
    },
)
def revisar_documento(
    documento_id: int, datos: RevisionDocumento, conexion: Conexion, admin: Admin
) -> DocumentoRevisado:
    """Revisa un pendiente o rectifica un aceptado a rechazado de forma atómica.

    El revisor procede de la dependencia del backend. Los documentos aceptados
    no pueden sustituirse. Cada entrega conserva únicamente su última revisión.
    """
    with conexion.transaction():
        # Localiza la tarea sin reservar el documento antes que la asignación.
        referencia = conexion.execute(
            "SELECT tarea_cliente_id FROM documento WHERE id = %s", (documento_id,)
        ).fetchone()
        if referencia is None:
            raise HTTPException(404, "No se encontró el documento.")
        tarea_id = referencia["tarea_cliente_id"]
        if tarea_id is None:
            raise HTTPException(409, "El documento no está asociado a una tarea.")
        reservar_asignacion(conexion, tarea_id)
        documento = conexion.execute(
            "SELECT * FROM documento WHERE id = %s FOR UPDATE", (documento_id,)
        ).fetchone()
        if documento is None:
            raise HTTPException(404, "No se encontró el documento.")
        rectificar = documento["estado"] == "aceptado" and datos.estado == "rechazado"
        if documento["estado"] != "pendiente" and not rectificar:
            raise HTTPException(
                409,
                "Solo se revisan pendientes o se rectifica un aceptado a rechazado.",
            )
        tarea = buscar_tarea(conexion, tarea_id)
        if tarea["recorrido_cerrado"]:
            raise HTTPException(
                409, "El recorrido está cerrado y no admite revisiones."
            )
        estados = ("hecha",) if rectificar else ("pendiente", "en_curso")
        if tarea["tipo"] != "subir" or tarea["estado"] not in estados:
            raise HTTPException(
                409, "El estado de la tarea documental no permite esa revisión."
            )
        if (
            rectificar
            and conexion.execute(
                "SELECT id FROM documento WHERE tarea_cliente_id = %s"
                " AND estado = 'aceptado' AND id <> %s LIMIT 1",
                (tarea_id, documento_id),
            ).fetchone()
        ):
            raise HTTPException(409, "La tarea tiene otro documento aceptado.")
        revisor = conexion.execute(
            "SELECT id FROM usuario WHERE id = %s AND rol = 'admin' AND activo",
            (admin,),
        ).fetchone()
        if revisor is None:
            raise HTTPException(503, "El administrador provisional no está disponible.")
        revisado = conexion.execute(
            """
            UPDATE documento
            SET estado = %s, comentario_revision = %s,
                revisado_por = %s, revisado_en = now()
            WHERE id = %s RETURNING *
            """,
            (datos.estado, datos.comentario_revision, admin, documento_id),
        ).fetchone()
        actualizada = None
        if datos.estado == "aceptado" or rectificar:
            # La revisión aún no está confirmada: un fallo revierte ambas partes.
            estado = "pendiente" if rectificar else "hecha"
            actualizada = aplicar_cambio(
                tarea_id, CambioTarea(estado=estado), conexion, tarea
            )
        return DocumentoRevisado(**revisado, tarea=actualizada)


@router.get("/api/documentos")
def listar_documentos(
    conexion: Conexion, response: Response, estado: EstadoDocumento | None = None
) -> list[DocumentoListado]:
    """Documentos con contexto para el equipo, por antigüedad de entrega.

    Con estado=pendiente solo incluye entregas revisables de asignaciones abiertas.
    Sin filtro incluye también el histórico y documentos sin tarea. Pendiente de
    autenticación: este listado global deberá restringirse al rol admin.
    """
    response.headers["Cache-Control"] = "no-store"
    return conexion.execute(
        f"""
        SELECT {COLUMNAS_LECTURA},
               contacto.nombre AS cliente_nombre, contacto.apellidos AS cliente_apellidos,
               p.nombre AS tarea_nombre, f.nombre AS fase_nombre,
               programa.nombre AS programa,
               origen.nombre AS pais_origen, destino.nombre AS pais_destino,
               a.id AS asignacion_id,
               CASE WHEN a.id IS NOT NULL THEN a.fecha_fin IS NOT NULL END AS asignacion_cerrada
        FROM documento d
        JOIN cliente c ON c.id = d.cliente_id
        LEFT JOIN cliente_contacto contacto ON contacto.cliente_id = c.id
        JOIN programa ON programa.id = c.programa_id
        JOIN pais origen ON origen.id = c.pais_origen_id
        JOIN pais destino ON destino.id = c.pais_destino_id
        LEFT JOIN tarea_cliente t ON t.id = d.tarea_cliente_id
        LEFT JOIN asignacion a ON a.id = t.asignacion_id
        LEFT JOIN paso p ON p.id = t.paso_id
        LEFT JOIN fase f ON f.id = p.fase_id
        LEFT JOIN usuario revisor ON revisor.id = d.revisado_por
        WHERE (%(estado)s::text IS NULL OR d.estado = %(estado)s)
          AND (%(estado)s::text IS DISTINCT FROM 'pendiente' OR (
              a.id IS NOT NULL AND a.fecha_fin IS NULL
              AND t.estado IN ('pendiente', 'en_curso') AND p.tipo = 'subir'
          ))
        ORDER BY d.subido_en, d.id
        """,
        {"estado": estado},
    ).fetchall()


@router.get(
    "/api/tareas/{tarea_id}/documentos",
    responses={404: {"description": "La tarea no existe."}},
)
def historial_documentos(
    tarea_id: int, conexion: Conexion, response: Response
) -> list[DocumentoConRevision]:
    """Todos los intentos, del más antiguo al más reciente, incluso en recorridos cerrados.

    Pendiente de autenticación: comprobar propiedad de la tarea o rol admin antes
    de devolver metadatos, comentarios y datos de revisión.
    """
    response.headers["Cache-Control"] = "no-store"
    existe = conexion.execute(
        "SELECT id FROM tarea_cliente WHERE id = %s", (tarea_id,)
    ).fetchone()
    if existe is None:
        raise HTTPException(404, "No se encontró la tarea.")
    return conexion.execute(
        f"""
        SELECT {COLUMNAS_LECTURA}
        FROM documento d
        LEFT JOIN usuario revisor ON revisor.id = d.revisado_por
        WHERE d.tarea_cliente_id = %s
        ORDER BY d.subido_en, d.id
        """,
        (tarea_id,),
    ).fetchall()


@router.head("/api/documentos/{documento_id}/fichero", include_in_schema=False)
@router.get(
    "/api/documentos/{documento_id}/fichero",
    response_class=DescargaDocumento,
    responses={
        200: {
            "description": "PDF e imágenes inline; Word attachment, con el nombre original.",
            "content": {
                mime: {"schema": {"type": "string", "format": "binary"}}
                for mime in ficheros.FORMATOS["documento"]
            },
        },
        404: {"description": "El documento no existe o su fichero no está disponible."},
    },
)
def descargar_documento(documento_id: int, conexion: Conexion) -> DescargaDocumento:
    """Abre PDF e imágenes; descarga Word, siempre con el nombre original.

    La petición solo selecciona un id; la clave se lee de PostgreSQL y se valida
    en almacenamiento. Pendiente de autenticación: exigir propiedad o rol admin
    antes de abrir el fichero. El administrador provisional no protege esta ruta.
    """
    documento = conexion.execute(
        "SELECT ruta_bucket, nombre_original, tipo_mime FROM documento WHERE id = %s",
        (documento_id,),
    ).fetchone()
    if documento is None:
        raise HTTPException(404, "No se encontró el documento.")
    try:
        ruta = almacenamiento.abrir(documento["ruta_bucket"])
    except (OSError, ValueError):
        raise HTTPException(404, "El fichero no está disponible.") from None
    return DescargaDocumento(
        ruta,
        media_type=documento["tipo_mime"],
        filename=documento["nombre_original"],
        content_disposition_type=(
            "attachment"
            if ruta.suffix.lstrip(".") in ficheros.SE_DESCARGAN
            else "inline"
        ),
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )
