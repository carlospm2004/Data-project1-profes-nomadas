// Llamadas a la API de perfiles (backend/app/perfiles.py).

import { json, pedir } from './peticiones.ts'

export type PerfilResumen = {
  id: number
  nombre: string
  descripcion: string | null
  activo: boolean
  programa_id: number
  programa: string
  pais_origen_id: number
  origen: string
  pais_destino_id: number
  destino: string
  total_fases: number
  clientas_activas: number // con este perfil asignado ahora
}

export type FaseDelPerfil = {
  id: number
  nombre: string
  pais: string | null
  orden: number // las fases paralelas comparten número
  total_pasos: number
}

export type Perfil = PerfilResumen & { fases: FaseDelPerfil[] }

export type Programa = { id: number; nombre: string }

export type FaseElegida = { fase_id: number; orden: number }

/** A quién le puede llegar una fase añadida al perfil, o a quién se le puede quitar. */
export type ClientaDeUnaFase = {
  id: number
  nombre: string
  pasos_que_cambian: number
  pasos_que_conserva: number
}

/** Las clientas que reciben el cambio de una fase: ninguna, si la lista está vacía. */
export type DestinatariasDeFase = { fase_id: number; clientas: number[] }

export type DatosPerfil = {
  nombre: string
  descripcion: string | null
  programa_id: number
  pais_origen_id: number
  pais_destino_id: number
  fases: FaseElegida[]
}

export const listarPerfiles = (): Promise<PerfilResumen[]> => pedir('/api/perfiles')
export const verPerfil = (id: number): Promise<Perfil> => pedir(`/api/perfiles/${id}`)
export const crearPerfil = (datos: DatosPerfil): Promise<Perfil> =>
  pedir('/api/perfiles', json('POST', datos))
export const editarPerfil = (
  id: number,
  datos: Partial<DatosPerfil> & { activo?: boolean; clientas_por_fase?: DestinatariasDeFase[] },
): Promise<Perfil> => pedir(`/api/perfiles/${id}`, json('PATCH', datos))
/** Si el perfil lleva la fase, para quitarla; si no, para añadirla. */
export const clientasDelCambio = (id: number, faseId: number): Promise<ClientaDeUnaFase[]> =>
  pedir(`/api/perfiles/${id}/fases/${faseId}/clientas`)
export const borrarPerfil = (id: number): Promise<void> =>
  pedir(`/api/perfiles/${id}`, { method: 'DELETE' })

export const listarProgramas = (): Promise<Programa[]> => pedir('/api/programas')

/** "1 fase", "6 fases". */
export function contarFases(n: number): string {
  return n === 1 ? '1 fase' : `${n} fases`
}
