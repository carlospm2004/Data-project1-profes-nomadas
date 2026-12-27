import { type ReactNode } from 'react'
import selloIrlanda from '../recursos/sello-irlanda.svg'
import selloNoruega from '../recursos/sello-noruega.svg'
import trayecto from '../recursos/trayecto.svg'
import { conMayuscula } from '../formato.ts'
import './CabeceraViaje.css'
import Etiqueta from './Etiqueta.tsx'

// Un país nuevo funciona sin sello: se añade cuando haya dibujo.
const SELLOS: Record<string, string> = { Irlanda: selloIrlanda, Noruega: selloNoruega }

type Props = {
  destino?: string
  origen?: string
  programa?: string
  children: ReactNode // el título
}

/** Cabecera azul de una tarjeta de viaje: programa, título, trayecto y sello del destino. */
function CabeceraViaje({ destino, origen, programa, children }: Props) {
  const sello = destino && SELLOS[destino]
  return (
    <div className={destino === 'Noruega' ? 'viaje noruega' : 'viaje'}>
      <div>
        {programa && <Etiqueta color="lila">{conMayuscula(programa)}</Etiqueta>}
        {children}
        {origen && destino && (
          <p className="trayecto">
            {origen}
            <img src={trayecto} alt="a" />
            {destino}
          </p>
        )}
      </div>
      {sello && <img className="sello" src={sello} alt="" />}
    </div>
  )
}

export default CabeceraViaje
