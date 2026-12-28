import { type ReactNode, useState } from 'react'
import { mensajeError } from '../api/peticiones.ts'
import { hoy } from '../formato.ts'
import Ventana from './Ventana.tsx'

type Props = {
  titulo: string
  accion: string
  queFallo: string
  dia?: string // el que sale puesto; si no, hoy
  desde?: string // el primero que se puede elegir
  enviar: (dia: string) => Promise<void>
  cerrar: () => void
  children?: ReactNode // qué va a pasar
}

/** Confirma un cambio y pregunta qué día fue de verdad, que puede no ser hoy. */
function PedirFecha({ titulo, accion, queFallo, dia: inicial, desde, enviar, cerrar, children }: Props) {
  const [dia, setDia] = useState(() => inicial ?? hoy())
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  async function confirmar() {
    setEnviando(true)
    setError('')
    try {
      await enviar(dia)
    } catch (e) {
      setError(mensajeError(e, queFallo))
      setEnviando(false)
    }
  }

  return (
    <Ventana titulo={titulo} cerrar={cerrar} bloqueada={enviando}>
      {children}
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault()
          if (!enviando) void confirmar()
        }}
      >
        <label>
          ¿Qué día fue?
          <input
            type="date"
            required
            min={desde}
            max={hoy()}
            value={dia}
            onChange={(e) => setDia(e.target.value)}
          />
        </label>
        {error && (
          <p className="alerta" role="alert">
            {error}
          </p>
        )}
        <div className="botones">
          <button type="button" className="boton-secundario" disabled={enviando} onClick={cerrar}>
            Cancelar
          </button>
          <button type="submit" className="boton" disabled={enviando}>
            {enviando ? 'Guardando…' : accion}
          </button>
        </div>
      </form>
    </Ventana>
  )
}

export default PedirFecha
