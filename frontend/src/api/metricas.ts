// Llamadas a la API de métricas (backend/app/metricas.py). Cada fórmula está en docs/metricas.md.

import { type DependeDe } from './fases.ts'
import { type EstadoClienta } from './paises.ts'
import { pedir } from './peticiones.ts'

/** Con menos de 5 datos, `dias` viene vacío y solo se enseña cuántos hay. */
export type Mediana = { dias: number | null; muestras: number }

export type AvanceMedio = {
  id: number
  nombre: string
  porcentaje: number | null // vacío con menos de 5 clientas
  clientas: number
}

/** Un paso y su fase, porque hay pasos de fases distintas que se llaman igual. */
type PasoContado = { paso_id: number; paso: string; fase: string }

export type Atasco = PasoContado & { en_curso: number; con_retraso: number }

export type TiempoPorPaso = PasoContado & {
  dias_esperados: number | null
  // Vacíos si se ha hecho menos de 5 veces
  mediana: number | null
  p75: number | null
  p90: number | null
  muestras: number
}

export type Metricas = {
  clientas: number // cuántas entran con los filtros
  hoy: {
    necesitan_empujon: { cliente_id: number; nombre: string }[]
    pasos_con_retraso: {
      cliente_id: number
      nombre: string
      tarea_id: number
      paso: string
      dias_retraso: number
    }[]
    documentos_por_revisar: number
    dias_en_revisar: Mediana
    espera: Record<DependeDe, number>
  }
  proceso: {
    por_estado: Record<EstadoClienta, number>
    por_ritmo: {
      bien: number
      lento: number
      empujon: number
      con_datos: number
      sin_datos: number
    }
    por_fase: { fase_id: number; fase: string; clientas: number }[]
    sin_perfil: number
    avance_por_perfil: AvanceMedio[]
    avance_por_fase: AvanceMedio[]
    atascos: Atasco[]
    tiempo_por_paso: TiempoPorPaso[]
  }
  resultados: {
    colocadas: { meses: number; clientas: number; colocadas: number; porcentaje: number | null }[]
    como_terminan: {
      clientas: number
      terminan: number
      abandonan: number
      porcentaje_terminan: number | null
      porcentaje_abandonan: number | null
    }
    abandonos: { dias_hasta_la_baja: Mediana; pasos: (PasoContado & { clientas: number })[] }
    dias_hasta_colocarse: Mediana
  }
}

export type FiltrosMetricas = { programa_id: string; pais_destino_id: string; responsable_id: string }

/** Un filtro vacío no se envía: son todas. */
export function verMetricas(filtros: Partial<FiltrosMetricas> = {}) {
  const elegidos = new URLSearchParams(Object.entries(filtros).filter(([, valor]) => valor))
  return pedir<Metricas>(`/api/metricas${elegidos.size > 0 ? `?${elegidos}` : ''}`)
}

/** Cuántas clientas tienen algún paso con retraso: una puede tener dos a la vez. */
export const clientasConRetraso = ({ hoy }: Metricas) =>
  new Set(hoy.pasos_con_retraso.map((r) => r.cliente_id)).size
