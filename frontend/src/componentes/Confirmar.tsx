import { type ReactNode, useState } from 'react'
import Ventana from './Ventana.tsx'

type Props = {
  titulo: string
  accion: string // lo que hace el botón: «Borrar la fase»
  confirmar: () => Promise<void>
  cerrar: () => void
  children: ReactNode // qué va a pasar
}

/** Pide confirmación antes de algo que no se puede deshacer. */
function Confirmar({ titulo, accion, confirmar, cerrar, children }: Props) {
  const [enviando, setEnviando] = useState(false)

  async function aceptar() {
    setEnviando(true)
    await confirmar()
    cerrar()
  }

  return (
    <Ventana titulo={titulo} cerrar={cerrar} bloqueada={enviando}>
      <p>{children}</p>
      <div className="botones">
        <button type="button" className="boton-secundario" disabled={enviando} onClick={cerrar}>
          Cancelar
        </button>
        <button type="button" className="boton" disabled={enviando} onClick={aceptar}>
          {accion}
        </button>
      </div>
    </Ventana>
  )
}

export default Confirmar
