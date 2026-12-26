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

type Tarea = {
  id: number
  nombre: string
  estado: 'pendiente' | 'en_curso' | 'hecha' | 'omitida'
  fecha_inicio: string | null
  fecha_fin: string | null
  dias_en_curso: number | null
}

export type Recorrido = {
  nombre: string | null
  apellidos: string | null
  perfil: string | null
  fecha_inicio: string | null
  fecha_fin: string | null
  fases: { id: number; nombre: string; tareas: Tarea[] }[]
}

export function verRecorrido(id: number) {
  return pedir<Recorrido>(`/api/clientas/${id}/recorrido`)
}
