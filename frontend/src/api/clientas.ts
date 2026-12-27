import { type TipoContenido } from './contenidos.ts'
import { type DependeDe, type TipoPaso } from './fases.ts'
import { pedir } from './peticiones.ts'

export interface Clienta {
  id: number
  nombre: string | null
  apellidos: string | null
  estado: 'activa' | 'pausada' | 'colocada' | 'baja'
  programa: string
  destino: string
  perfil: string | null
}

export function listarClientas() {
  return pedir<Clienta[]>('/api/clientas')
}

export type PerfilDisponible = { id: number; nombre: string; pasos: number }

export function perfilesDisponibles(id: number) {
  return pedir<PerfilDisponible[]>(`/api/clientas/${id}/perfiles`)
}

export function asignarPerfil(id: number, perfilId: number) {
  return pedir<{ asignacion_id: number; tareas_generadas: number }>(
    `/api/clientas/${id}/asignaciones`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ perfil_id: perfilId }),
    },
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
  bloqueada_por: { nombre: string; fase: string } | null // lo que hay que completar antes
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

export function verRecorrido(id: number) {
  return pedir<Recorrido>(`/api/clientas/${id}/recorrido`)
}

/** Lo que hay que decirle a la profe sobre un paso, de lo más urgente a lo menos. */
export type AvisoProgreso = {
  tipo: 'documento_rechazado' | 'paso_con_retraso' | 'paso_disponible'
  tarea_id: number
  comentario: string | null // por qué se rechazó el documento
}

/** De la respuesta, lo que usa el portal. En pausa o terminada no hay avisos. */
export type Progreso = { estado: Clienta['estado']; avisos: AvisoProgreso[] }

export function verProgreso(id: number) {
  return pedir<Progreso>(`/api/clientas/${id}/progreso`)
}

const terminada = (tarea: Tarea) => tarea.estado === 'hecha' || tarea.estado === 'omitida'

/** Marca una tarea como hecha, con la fecha de hoy. */
export function completarTarea(id: number) {
  return pedir<{ id: number; estado: string }>(`/api/tareas/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ estado: 'hecha' }),
  })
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
