// Llamadas a la API de fases y pasos (backend/app/fases.py).

import { pedir } from './peticiones.ts'

export type TipoPaso = 'ver' | 'subir' | 'marcar'
export type DependeDe = 'profe' | 'equipo' | 'externo'

export type FaseResumen = {
  id: number
  nombre: string
  descripcion: string | null
  pais_id: number | null // vacío si es común a todos los países
  pais: string | null
  total_pasos: number
  total_perfiles: number // en cuántos perfiles se usa
}

export type Paso = {
  id: number
  fase_id: number
  orden: number
  nombre: string
  tipo: TipoPaso
  depende_de: DependeDe
  bloqueante: boolean
  dias_esperados: number | null
  contenido_id: number | null
  contenido: string | null // su título
  hito_id: number | null
  hito: string | null
  tareas: number // cuántas clientas lo tienen en su recorrido, con esta versión u otra
}

/** Una clienta a la que le afecta cambiar un paso (backend/app/versiones.py). */
export type ClientaAfectada = {
  id: number
  nombre: string
  estado_tarea: 'pendiente' | 'en_curso' | null // vacío si aún no tiene el paso
  version_anterior: boolean // sigue con una versión anterior del paso
}

export type Fase = FaseResumen & {
  pasos: Paso[]
  perfiles: { id: number; nombre: string; activo: boolean }[]
}

export type Hito = { id: number; nombre: string; pais: string | null }

export type DatosFase = { nombre: string; descripcion: string | null; pais_id: number | null }

export type DatosPaso = {
  nombre: string
  tipo: TipoPaso
  depende_de: DependeDe
  bloqueante: boolean
  dias_esperados: number | null
  contenido_id: number | null
  hito_id: number | null
}

export const NOMBRE_TIPO_PASO: Record<TipoPaso, string> = {
  ver: 'Ver un contenido',
  subir: 'Subir un documento',
  marcar: 'Marcar como hecho',
}

export const NOMBRE_DEPENDE_DE: Record<DependeDe, string> = {
  profe: 'De la profe',
  equipo: 'Del equipo',
  externo: 'De alguien externo',
}

const json = (metodo: string, datos: unknown): RequestInit => ({
  method: metodo,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(datos),
})

export const listarFases = (): Promise<FaseResumen[]> => pedir('/api/fases')
export const verFase = (id: number): Promise<Fase> => pedir(`/api/fases/${id}`)
export const crearFase = (datos: DatosFase): Promise<Fase> =>
  pedir('/api/fases', json('POST', datos))
export const editarFase = (id: number, datos: DatosFase): Promise<Fase> =>
  pedir(`/api/fases/${id}`, json('PATCH', datos))
export const borrarFase = (id: number): Promise<void> =>
  pedir(`/api/fases/${id}`, { method: 'DELETE' })

// Al añadir o editar un paso que ya tienen clientas, la API pide cuáles reciben el
// cambio. Hasta que la pantalla lo pregunte (#45), se hace lo de siempre: el paso
// nuevo no llega a nadie y la edición llega a todas (menos a las tareas hechas).
export const clientasConElPaso = (id: number): Promise<ClientaAfectada[]> =>
  pedir(`/api/pasos/${id}/clientas`)
export const clientasDeLaFase = (faseId: number): Promise<ClientaAfectada[]> =>
  pedir(`/api/fases/${faseId}/clientas`)
export const crearPaso = (faseId: number, datos: DatosPaso): Promise<Paso> =>
  pedir(`/api/fases/${faseId}/pasos`, json('POST', { ...datos, clientas: [] }))
export async function editarPaso(id: number, datos: DatosPaso): Promise<Paso> {
  const afectadas = await clientasConElPaso(id)
  const clientas = afectadas.map((clienta) => clienta.id)
  return pedir(`/api/pasos/${id}`, json('PATCH', { ...datos, clientas }))
}
export const borrarPaso = (id: number): Promise<void> =>
  pedir(`/api/pasos/${id}`, { method: 'DELETE' })
export const ordenarPasos = (faseId: number, pasos: number[]): Promise<Fase> =>
  pedir(`/api/fases/${faseId}/orden`, json('PUT', { pasos }))

export const listarHitos = (): Promise<Hito[]> => pedir('/api/hitos')

/** "1 perfil", "3 perfiles". */
export function contarPerfiles(n: number): string {
  return n === 1 ? '1 perfil' : `${n} perfiles`
}
