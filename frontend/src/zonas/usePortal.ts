import { useOutletContext } from 'react-router'
import { type Recorrido } from '../api/clientas.ts'

export type DatosPortal = {
  recorrido: Recorrido
  /** Vuelve a pedirlo, después de cambiar algo. Si falla, avisa Portal. */
  recargar: () => Promise<void>
  /** Se ha guardado un cambio, pero el recorrido que se ve es el de antes. */
  desactualizado: boolean
}

/** El recorrido de la profe, que carga Portal, para las páginas de dentro. */
export function usePortal() {
  return useOutletContext<DatosPortal>()
}
