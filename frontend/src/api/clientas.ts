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
