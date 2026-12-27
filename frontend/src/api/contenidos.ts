// Llamadas a la API de contenidos (backend/app/contenidos.py).

import { pedir } from './peticiones.ts'

export { ErrorApi } from './peticiones.ts'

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

/** Falla si el fichero no se puede abrir. No lo descarga. */
export function comprobarFichero(id: number): Promise<void> {
  return pedir(urlFichero(id), { method: 'HEAD' })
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

/** Dato corto para el listado: "7 min", "35 KB" o "teachingcouncil.ie". */
export function detalle(
  contenido: Pick<Contenido, 'url_externa' | 'duracion_seg' | 'tamano_bytes'>,
): string {
  if (contenido.url_externa) return dominio(contenido.url_externa)
  if (contenido.duracion_seg === null) return formatearTamano(contenido.tamano_bytes)
  return `${Math.max(1, Math.round(contenido.duracion_seg / 60))} min`
}

function dominio(url: string): string {
  return URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : url
}
