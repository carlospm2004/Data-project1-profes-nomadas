import { type TipoContenido } from '../api/contenidos.ts'
import { type NombreIcono } from './Icono.tsx'

export const ICONO_TIPO: Record<TipoContenido, NombreIcono> = {
  video: 'video',
  documento: 'papeles',
  enlace: 'enlace',
}
