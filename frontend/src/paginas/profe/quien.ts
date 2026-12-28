import { type Tarea } from '../../api/clientas.ts'
import { type DependeDe } from '../../api/fases.ts'

/** De quién depende un paso, dicho a la profe. */
export const QUIEN: Record<DependeDe, string> = {
  profe: 'Te toca a ti',
  equipo: 'Lo hacemos nosotras',
  externo: 'Depende de un tercero',
}

export const EN_REVISION = 'Pendiente de revisar'

/** Si ya ha entregado el documento y falta que lo revise el equipo. */
export const enRevision = (tarea: Tarea) =>
  tarea.documento === 'pendiente' && tarea.estado !== 'hecha'

/** A quién le toca ahora un paso sin terminar, dicho a la profe. */
export const aQuienLeToca = (tarea: Tarea) =>
  enRevision(tarea) ? EN_REVISION : QUIEN[tarea.depende_de]
