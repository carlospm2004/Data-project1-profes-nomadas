// Petición común a la API: devuelve el JSON o lanza ErrorApi con el mensaje del backend.

/** Error de la API con el mensaje que devuelve en "detail", o vacío si no trae ninguno. */
export class ErrorApi extends Error {
  readonly estado: number

  constructor(estado: number, mensaje: string) {
    super(mensaje)
    this.estado = estado
  }
}

export async function pedir<T>(url: string, opciones?: RequestInit): Promise<T> {
  const respuesta = await solicitar(url, opciones)
  return (respuesta.status === 204 ? undefined : await respuesta.json()) as T
}

/** Opciones para enviar datos en JSON. */
export const json = (metodo: string, datos: unknown): RequestInit => ({
  method: metodo,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(datos),
})

/** Falla si el fichero no está disponible. Dice si se descarga en vez de verse. No lo baja. */
export async function comprobarFichero(url: string): Promise<{ seDescarga: boolean }> {
  const { headers } = await solicitar(url, { method: 'HEAD' })
  return { seDescarga: headers.get('content-disposition')?.startsWith('attachment') ?? false }
}

async function solicitar(url: string, opciones?: RequestInit): Promise<Response> {
  const respuesta = await fetch(url, opciones)
  if (respuesta.ok) return respuesta
  // FastAPI devuelve "detail" como texto en nuestros errores, o como lista
  // cuando falla la validación de los campos.
  let mensaje = ''
  try {
    const { detail } = await respuesta.json()
    if (typeof detail === 'string') mensaje = detail
    else if (Array.isArray(detail)) mensaje = 'Revisa los campos del formulario.'
  } catch {
    // La respuesta no era JSON (por ejemplo, un error de nginx).
  }
  throw new ErrorApi(respuesta.status, mensaje)
}

/**
 * Mensaje para la pantalla. Si la API explica qué pasa (la fase está en uso, falta un
 * campo…), se enseña eso. Si no (sin conexión, un fallo del servidor…), qué ha fallado y
 * qué hacer, nunca el error técnico.
 */
export function mensajeError(
  error: unknown,
  queFallo: string,
  queHacer = 'Vuelve a intentarlo en un momento.',
): string {
  if (error instanceof ErrorApi && error.estado < 500 && error.message) return error.message
  return `${queFallo} ${queHacer}`
}

/** Lo mismo al cargar una pantalla. De la API solo interesa que algo no existe (404). */
export function mensajeCarga(error: unknown, queFallo: string): string {
  if (error instanceof ErrorApi && error.estado === 404 && error.message) return error.message
  return `${queFallo} Vuelve a intentarlo recargando la página.`
}
