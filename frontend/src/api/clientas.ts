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

export type Tarea = {
  id: number
  nombre: string
  estado: 'pendiente' | 'en_curso' | 'hecha' | 'omitida'
  fecha_inicio: string | null
  fecha_fin: string | null
  dias_en_curso: number | null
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

const terminada = (tarea: Tarea) => tarea.estado === 'hecha' || tarea.estado === 'omitida'

/** Por dónde va un recorrido. Una tarea omitida no cuenta como hecha, pero no deja la fase a medias. */
export function avance({ fases }: Pick<Recorrido, 'fases'>) {
  const tareas = fases.flatMap((fase) => fase.tareas)
  const posicion = fases.findIndex((fase) => !fase.tareas.every(terminada))
  return {
    hechas: tareas.filter((t) => t.estado === 'hecha').length,
    total: tareas.length,
    /** La primera fase sin terminar y su posición (desde 1); vacía si está todo terminado. */
    faseActual: posicion === -1 ? null : { fase: fases[posicion], posicion: posicion + 1 },
    /** Parte terminada de cada fase, de 0 a 1. */
    partes: fases.map((f) => f.tareas.filter(terminada).length / f.tareas.length),
  }
}
