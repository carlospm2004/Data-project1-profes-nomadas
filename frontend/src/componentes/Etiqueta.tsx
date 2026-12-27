import { type ReactNode } from 'react'
import { type EstadoClienta } from '../api/paises.ts'

type Color = 'crema' | 'lila' | 'amarilla' | 'azul' | 'verde'

/** Etiqueta redonda con un dato corto. La verde lleva un punto delante. */
function Etiqueta({ color = 'crema', children }: { color?: Color; children: ReactNode }) {
  return <span className={`etiqueta ${color}`}>{children}</span>
}

const ESTADOS: Record<EstadoClienta, { texto: string; color: Color }> = {
  activa: { texto: 'Activa', color: 'verde' },
  pausada: { texto: 'En pausa', color: 'amarilla' },
  colocada: { texto: 'Colocada', color: 'lila' },
  baja: { texto: 'Baja', color: 'crema' },
}

/** Estado de una clienta (`cliente.estado`), siempre con el mismo color. */
export function EtiquetaEstado({ estado }: { estado: EstadoClienta }) {
  return <Etiqueta color={ESTADOS[estado].color}>{ESTADOS[estado].texto}</Etiqueta>
}

export default Etiqueta
