import { type ReactNode } from 'react'
import Icono from './Icono.tsx'

/** Los tres estados de una pantalla con datos (DESIGN.md, sección 6) y el aviso amarillo. */

export function Cargando({ children = 'Cargando…' }: { children?: ReactNode }) {
  return (
    <div className="tarjeta estado" role="status">
      {children}
    </div>
  )
}

export function MensajeError({ children }: { children: ReactNode }) {
  return (
    <div className="tarjeta estado error" role="alert">
      {children}
    </div>
  )
}

export function SinDatos({ children }: { children: ReactNode }) {
  return <div className="tarjeta estado">{children}</div>
}

export function Aviso({ children }: { children: ReactNode }) {
  return (
    <div className="aviso">
      <Icono nombre="info" />
      <div>{children}</div>
    </div>
  )
}
