import { type Tarea } from '../../api/clientas.ts'
import { contarDias } from '../../formato.ts'
import { enRevision } from './quien.ts'

/**
 * Los días de un paso sin terminar: «5 días de 7 previstos» o «7 días previstos» si no ha
 * empezado o empieza hoy. Vacío si no hay nada que decir: el admin no los enseña (la API no los manda), no
 * ha puesto días previstos en uno sin empezar o ya ha entregado el documento y espera al equipo.
 */
export function tiempoDelPaso(tarea: Tarea): string {
  const { estado, dias_en_curso: dias, dias_esperados: previstos } = tarea
  if (estado === 'hecha' || estado === 'omitida' || enRevision(tarea)) return ''
  if (estado === 'en_curso' && dias) {
    if (previstos === null) return contarDias(dias)
    return `${contarDias(dias)} de ${previstos} ${previstos === 1 ? 'previsto' : 'previstos'}`
  }
  if (previstos === null) return ''
  return `${contarDias(previstos)} ${previstos === 1 ? 'previsto' : 'previstos'}`
}
