import { type TipoContenido } from './contenidos.ts'
import { type Documento } from './documentos.ts'
import { type DependeDe, type TipoPaso } from './fases.ts'
import { contarDias } from '../formato.ts'
import { json, pedir } from './peticiones.ts'

export type PasoEnCurso = {
  tarea_id: number
  nombre: string
  depende_de: DependeDe
  dias: number | null
  dias_esperados: number | null
  dias_retraso: number | null // 0 si va a tiempo; vacío si no se sabe o está en pausa
  por_revisar: boolean // ya ha entregado el documento: el retraso no es suyo
}

/** El mismo criterio que «Pasos con retraso hoy» de las métricas (docs/metricas.md). */
export const conRetraso = (paso: PasoEnCurso) => !!paso.dias_retraso && !paso.por_revisar

/** "60 días · 30 previstos". */
export const plazo = ({ dias, dias_esperados }: PasoEnCurso) =>
  [dias !== null && contarDias(dias), dias_esperados !== null && `${dias_esperados} previstos`]
    .filter(Boolean)
    .join(' · ')

export const NOMBRE_RITMO = {
  bien: 'Va bien',
  lento: 'Va lento',
  empujon: 'Necesita un empujón',
  'sin-datos': 'Sin datos todavía',
}

/** Los días desde el último hito, comparados con lo que tardaron otras profes. */
export type Ritmo = {
  resultado: keyof typeof NOMBRE_RITMO
  tramo: {
    desde: string
    hasta: string
    dias: number
    normal: { dias_p25: number; dias_p75: number; dias_p90: number } | null // sin datos bastantes
  } | null
}

export type Avance = {
  pasos_hechos: number
  pasos_total: number
  pasos_en_curso: PasoEnCurso[] // varios si hay fases a la vez
  ritmo: Ritmo | null // vacío si no está activa
}

export interface Clienta {
  id: number
  nombre: string | null
  apellidos: string | null
  estado: 'activa' | 'pausada' | 'colocada' | 'baja'
  programa: string
  destino: string
  responsable: string | null
  perfil: string | null
  avance: Avance
}

export const nombreCompleto = ({ nombre, apellidos }: Pick<Clienta, 'nombre' | 'apellidos'>) =>
  [nombre, apellidos].filter(Boolean).join(' ') || 'Sin nombre'

export function listarClientas() {
  return pedir<Clienta[]>('/api/clientas')
}

export type PerfilDisponible = {
  id: number
  nombre: string
  pasos: number
  // Los que cerró con ese perfil, por si sigue en uno. El último, primero
  anteriores: {
    asignacion_id: number
    fecha_fin: string
    pasos_hechos: number
    pasos_omitidos: number
    documentos: number
  }[]
}

export function perfilesDisponibles(id: number) {
  return pedir<PerfilDisponible[]>(`/api/clientas/${id}/perfiles`)
}

/** Empieza de cero, o sigue en un recorrido que ya tenía con ese perfil. */
export function asignarPerfil(id: number, perfilId: number, seguirEn?: number) {
  return pedir<{ asignacion_id: number; tareas_generadas: number }>(
    `/api/clientas/${id}/asignaciones`,
    json('POST', { perfil_id: perfilId, seguir_asignacion_id: seguirEn }),
  )
}

export type Material = {
  id: number
  tipo: TipoContenido
  titulo: string
  url_externa: string | null
  tamano_bytes: number | null
  duracion_seg: number | null
  tiene_fichero: boolean
}

export type Tarea = {
  id: number
  nombre: string
  tipo: TipoPaso
  depende_de: DependeDe
  bloqueante: boolean
  estado: 'pendiente' | 'en_curso' | 'hecha' | 'omitida'
  fecha_inicio: string | null
  fecha_fin: string | null
  dias_en_curso: number | null
  dias_esperados: number | null
  bloqueada_por: { nombre: string; fase: string } | null // lo que hay que completar antes
  documento: Documento['estado'] | null // el del último que entregó
  material: Material | null
  preguntas: { id: number; pregunta: string; respuesta: string }[]
}

export type FaseRecorrido = {
  id: number
  nombre: string
  orden: number | null // las fases paralelas comparten número
  tareas: Tarea[]
}

export type Recorrido = {
  nombre: string | null
  apellidos: string | null
  programa: string
  origen: string
  destino: string
  perfil: string | null
  fecha_inicio: string | null
  fecha_fin: string | null
  fases: FaseRecorrido[]
}

/** Con «profe», sin los tiempos de los pasos en los que el admin no los enseña. */
type Vista = 'admin' | 'profe'
const para = (vista: Vista) => (vista === 'profe' ? '?vista=profe' : '')

export function verRecorrido(id: number, vista: Vista = 'admin') {
  return pedir<Recorrido>(`/api/clientas/${id}/recorrido${para(vista)}`)
}

/** Lo que hay que decirle a la profe sobre un paso, de lo más urgente a lo menos. */
export type AvisoProgreso = {
  tipo: 'documento_rechazado' | 'paso_con_retraso' | 'paso_disponible'
  tarea_id: number
  comentario: string | null // por qué se rechazó el documento
}

/** En pausa o terminada no hay avisos. */
export type Progreso = Avance & { estado: Clienta['estado']; avisos: AvisoProgreso[] }

export function verProgreso(id: number, vista: Vista = 'admin') {
  return pedir<Progreso>(`/api/clientas/${id}/progreso${para(vista)}`)
}

const terminada = (tarea: Tarea) => tarea.estado === 'hecha' || tarea.estado === 'omitida'

/** Marca una tarea como hecha, con la fecha de hoy. */
export const completarTarea = (id: number) => cambiarTarea(id, 'hecha')

/**
 * Completa, omite o deshace una tarea («pendiente»). Con «hecha» en una que ya lo está,
 * corrige su fecha. Devuelve las posteriores que siguen hechas al deshacer una imprescindible.
 */
export function cambiarTarea(id: number, estado: 'hecha' | 'omitida' | 'pendiente', fecha?: string) {
  return pedir<{ posteriores_afectadas: { id: number; nombre: string }[] }>(
    `/api/tareas/${id}`,
    json('PATCH', { estado, fecha }),
  )
}

/** Cuántas tareas hay hechas y en total. Las omitidas no cuentan, igual que en la API. */
export function contarHechas(tareas: Tarea[]) {
  return {
    hechas: tareas.filter((t) => t.estado === 'hecha').length,
    total: tareas.filter((t) => t.estado !== 'omitida').length,
  }
}

/** Por dónde va un recorrido. Una tarea omitida no cuenta, pero no deja la fase a medias. */
export function avance({ fases }: Pick<Recorrido, 'fases'>) {
  const tareas = fases.flatMap((fase) => fase.tareas)
  const sinTerminar = fases.filter((fase) => !fase.tareas.every(terminada))
  const [primera] = sinTerminar
  return {
    ...contarHechas(tareas),
    /** La primera fase sin terminar y su posición (desde 1); vacía si está todo terminado. */
    faseActual: primera ? { fase: primera, posicion: fases.indexOf(primera) + 1 } : null,
    /** La fase actual y las que van a la vez que ella, si no están terminadas. */
    actuales: sinTerminar.filter(
      (fase) => fase === primera || (fase.orden !== null && fase.orden === primera.orden),
    ),
    /** Parte terminada de cada fase, de 0 a 1. */
    partes: fases.map((f) => f.tareas.filter(terminada).length / f.tareas.length),
  }
}
