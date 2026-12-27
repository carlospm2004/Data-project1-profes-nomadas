import { useOutletContext } from 'react-router'
import { type Recorrido } from '../api/clientas.ts'

export type DatosPortal = {
  recorrido: Recorrido
  /** Vuelve a pedirlo, después de cambiar algo. */
  recargar: () => Promise<void>
}

/** El recorrido de la profe, que carga Portal, para las páginas de dentro. */
export function usePortal() {
  return useOutletContext<DatosPortal>()
}
