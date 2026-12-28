// Llamadas a la API de preguntas frecuentes (backend/app/preguntas.py).

import { json, pedir } from './peticiones.ts'

export type Pregunta = {
  id: number
  pregunta: string
  respuesta: string
  activa: boolean // si la ven las profes
  paso_id: number | null // vacío si es general
  paso: string | null
  fase: string | null
  paso_retirado: boolean // ya no está en su fase, pero alguna clienta lo conserva
  orden: number // su posición entre las generales o entre las de su paso
}

export type DatosPregunta = Pick<
  Pregunta,
  'pregunta' | 'respuesta' | 'activa' | 'paso_id' | 'orden'
>

/** Una pregunta como la ve la profe: solo le llegan las visibles. */
export type PreguntaDeClienta = Pick<Pregunta, 'id' | 'pregunta' | 'respuesta' | 'paso'>

/** Un paso al que se le puede añadir una pregunta. */
export type PasoElegible = { id: number; nombre: string; fase_id: number; fase: string }

export const listarPreguntas = (): Promise<Pregunta[]> => pedir('/api/preguntas')
export const listarPasos = (): Promise<PasoElegible[]> => pedir('/api/preguntas/pasos')
/** Las generales y las de su recorrido. */
export const listarPreguntasDeClienta = (clientaId: number): Promise<PreguntaDeClienta[]> =>
  pedir(`/api/clientas/${clientaId}/preguntas`)
/** Sin orden, queda la última. */
export const crearPregunta = (
  datos: Omit<DatosPregunta, 'orden'> & { orden?: number },
): Promise<Pregunta> => pedir('/api/preguntas', json('POST', datos))
/** Solo cambia lo que se envía. */
export const editarPregunta = (id: number, datos: Partial<DatosPregunta>): Promise<Pregunta> =>
  pedir(`/api/preguntas/${id}`, json('PATCH', datos))
export const borrarPregunta = (id: number): Promise<void> =>
  pedir(`/api/preguntas/${id}`, { method: 'DELETE' })

export type Filtros = {
  texto: string
  donde: string // '' (todas), 'generales' o el id de un paso
  estado: '' | 'visibles' | 'ocultas'
}

export const SIN_FILTROS: Filtros = { texto: '', donde: '', estado: '' }

/** Sin mayúsculas ni tildes, para que «creche» encuentre «Crèche». */
const simplificar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Las preguntas que cumplen todos los filtros a la vez. */
export function filtrarPreguntas(preguntas: Pregunta[], { texto, donde, estado }: Filtros) {
  const buscado = simplificar(texto.trim())
  return preguntas.filter(
    (p) =>
      simplificar(`${p.pregunta}\n${p.respuesta}`).includes(buscado) &&
      (!donde || (donde === 'generales' ? p.paso_id === null : p.paso_id === Number(donde))) &&
      (!estado || p.activa === (estado === 'visibles')),
  )
}

/** Las que llevan ese texto en lo que ve la profe: la pregunta, la respuesta o el paso. */
export function buscarPreguntas(preguntas: PreguntaDeClienta[], texto: string) {
  const buscado = simplificar(texto.trim())
  return preguntas.filter((p) =>
    simplificar(`${p.pregunta}\n${p.respuesta}\n${p.paso ?? ''}`).includes(buscado),
  )
}

/** Agrupa por fase, conservando el orden, para los desplegables de pasos. */
export function agruparPorFase<T extends { fase: string | null }>(pasos: T[]): [string, T[]][] {
  const fases = new Map<string, T[]>()
  for (const paso of pasos) {
    const fase = paso.fase ?? ''
    fases.set(fase, [...(fases.get(fase) ?? []), paso])
  }
  return [...fases]
}
