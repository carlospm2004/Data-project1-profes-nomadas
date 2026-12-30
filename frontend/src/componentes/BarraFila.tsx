import { type ReactNode } from 'react'
import './BarraFila.css'

type Props = {
  nombre: ReactNode
  nota?: string // debajo del nombre: cuántas clientas incluye
  parte: number | null // de 0 a 1; vacía si no hay datos bastantes para compararla
  color?: 'lila' | 'verde' | 'naranja' | 'rojo'
  children: ReactNode // el dato, a la derecha
}

/** Fila de un gráfico de barras: nombre, barra y dato. Va dentro de una lista `barras`. */
function BarraFila({ nombre, nota, parte, color = 'lila', children }: Props) {
  return (
    <li className="barra-fila">
      <div className="barra-nombre">
        {nombre}
        {nota && <p className="nota">{nota}</p>}
      </div>
      <span className={`barra-dato ${color}`} aria-hidden="true">
        {parte !== null && <i style={{ width: `${parte * 100}%` }} />}
      </span>
      <strong>{children}</strong>
    </li>
  )
}

export default BarraFila
