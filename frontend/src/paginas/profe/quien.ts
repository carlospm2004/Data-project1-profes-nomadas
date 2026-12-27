import { type DependeDe } from '../../api/fases.ts'

/** De quién depende un paso, dicho a la profe. */
export const QUIEN: Record<DependeDe, string> = {
  profe: 'Te toca a ti',
  equipo: 'Lo hacemos nosotras',
  externo: 'Depende de un tercero',
}
