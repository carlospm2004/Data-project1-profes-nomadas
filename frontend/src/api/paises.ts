// Llamadas a la API de países (backend/app/paises.py y GET /api/paises).

import { pedir } from './peticiones.ts'

export type Pais = { id: number; codigo_iso: string; nombre: string }

export const listarPaises = (): Promise<Pais[]> => pedir('/api/paises')

export type EstadoClienta = 'activa' | 'pausada' | 'colocada' | 'baja'

export type FaseDelPerfil = {
  id: number
  nombre: string
  orden: number // las fases paralelas comparten número
  pasos: number
}

export type PerfilDelPais = {
  id: number
  nombre: string
  programa: string
  origen: string
  activo: boolean
  fases: FaseDelPerfil[]
}

export type ResumenPais = {
  id: number
  codigo_iso: string
  nombre: string
  clientas_destino: Record<EstadoClienta, number> // clientas que quieren trabajar en él
  clientas_origen: number // clientas que vienen de él
  perfiles: PerfilDelPais[] // recorridos que llevan a él
}

export const NOMBRE_ESTADO: Record<EstadoClienta, string> = {
  activa: 'Activas',
  pausada: 'En pausa',
  colocada: 'Colocadas',
  baja: 'De baja',
}

export async function resumenPaises(): Promise<ResumenPais[]> {
  const respuesta = await fetch('/api/paises/resumen')
  if (!respuesta.ok) throw new Error(`Error ${respuesta.status}`)
  return respuesta.json()
}

/** Total de clientas con un país como destino. */
export function totalClientas(pais: ResumenPais): number {
  return Object.values(pais.clientas_destino).reduce((a, b) => a + b, 0)
}

/** "1 clienta", "8 clientas". */
export function contarClientas(n: number): string {
  return n === 1 ? '1 clienta' : `${n} clientas`
}
