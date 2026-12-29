import { type ReactNode, useState } from 'react'
import Icono, { type NombreIcono } from './Icono.tsx'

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

type PropsAviso = { icono?: NombreIcono; children: ReactNode }

export function Aviso({ icono = 'info', children }: PropsAviso) {
  return (
    <div className="aviso">
      <Icono nombre={icono} />
      <div>{children}</div>
    </div>
  )
}

type PropsSinActualizar = {
  children: ReactNode // qué no se ha podido actualizar
  actualizar: () => Promise<void> // vuelve a pedirlo, sin repetir el cambio
}

/** El cambio se ha guardado, pero no se ha podido volver a pedir lo que se ve. */
export function SinActualizar({ children, actualizar }: PropsSinActualizar) {
  const [actualizando, setActualizando] = useState(false)

  async function reintentar() {
    setActualizando(true)
    await actualizar()
    setActualizando(false)
  }

  return (
    <div role="alert">
      <Aviso>
        <strong>Tu cambio está guardado</strong>
        <p>{children}</p>
        <button
          type="button"
          className="boton-secundario boton-pequeno"
          disabled={actualizando}
          onClick={reintentar}
        >
          {actualizando ? 'Actualizando…' : 'Actualizar'}
        </button>
      </Aviso>
    </div>
  )
}
