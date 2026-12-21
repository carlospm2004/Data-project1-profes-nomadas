// Llamadas a la API de contenidos (backend/app/contenidos.py).

export type TipoContenido = 'video' | 'documento' | 'enlace'

export type Contenido = {
  id: number
  tipo: TipoContenido
  titulo: string
  url_externa: string | null
  tipo_mime: string | null
  tamano_bytes: number | null
  duracion_seg: number | null
  fecha_subida: string
  tiene_fichero: boolean
  pasos: number // en cuántos pasos se usa
}

/** Una fase con los pasos que usan un contenido y los perfiles que la llevan. */
export type FaseQueLoUsa = {
  id: number
  nombre: string
  pais: string | null
  perfiles: string[]
  pasos: { id: number; nombre: string; orden: number }[]
}

export const NOMBRE_TIPO: Record<TipoContenido, string> = {
  video: 'Vídeo',
  documento: 'Documento',
  enlace: 'Enlace',
}

// Formatos que acepta la API para cada tipo (los mismos que FORMATOS en el backend).
export const FORMATOS: Record<'video' | 'documento', string> = {
  video: 'video/mp4',
  documento:
    'application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg',
}

export const MAXIMO_MB = 32

/** Error de la API con el mensaje que devuelve en "detail". */
export class ErrorApi extends Error {
  readonly estado: number

  constructor(estado: number, mensaje: string) {
    super(mensaje)
    this.estado = estado
  }
}

async function pedir<T>(url: string, opciones?: RequestInit): Promise<T> {
  const respuesta = await fetch(url, opciones)
  if (respuesta.ok) {
    return (respuesta.status === 204 ? undefined : await respuesta.json()) as T
  }
  // FastAPI devuelve "detail" como texto en nuestros errores, o como lista
  // cuando falla la validación de los campos.
  let mensaje = `Error ${respuesta.status}`
  try {
    const { detail } = await respuesta.json()
    if (typeof detail === 'string') mensaje = detail
    else if (Array.isArray(detail)) mensaje = 'Revisa los campos del formulario.'
  } catch {
    // La respuesta no era JSON (por ejemplo, un error de nginx).
  }
  throw new ErrorApi(respuesta.status, mensaje)
}

export function listarContenidos(tipo?: TipoContenido): Promise<Contenido[]> {
  return pedir(`/api/contenidos${tipo ? `?tipo=${tipo}` : ''}`)
}

export function verContenido(id: number): Promise<Contenido> {
  return pedir(`/api/contenidos/${id}`)
}

export function crearContenido(datos: FormData): Promise<Contenido> {
  return pedir('/api/contenidos', { method: 'POST', body: datos })
}

export function editarContenido(id: number, datos: FormData): Promise<Contenido> {
  return pedir(`/api/contenidos/${id}`, { method: 'PATCH', body: datos })
}

export function borrarContenido(id: number): Promise<void> {
  return pedir(`/api/contenidos/${id}`, { method: 'DELETE' })
}

export function pasosQueLoUsan(id: number): Promise<FaseQueLoUsa[]> {
  return pedir(`/api/contenidos/${id}/pasos`)
}

/** "1 paso", "3 pasos". */
export function contarPasos(pasos: number): string {
  return pasos === 1 ? '1 paso' : `${pasos} pasos`
}

export function urlFichero(id: number): string {
  return `/api/contenidos/${id}/fichero`
}

/** "1,5 MB", "820 KB"… */
export function formatearTamano(bytes: number | null): string {
  if (bytes === null) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toLocaleString('es', { maximumFractionDigits: 1 })} MB`
}

/** "7:05", "1:02:30"… */
export function formatearDuracion(segundos: number | null): string {
  if (segundos === null) return ''
  const h = Math.floor(segundos / 3600)
  const m = Math.floor((segundos % 3600) / 60)
  const s = String(segundos % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
