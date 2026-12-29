import { useEffect, useState } from 'react'
import { type Ficha, type PerfilActivo, quitarPerfil, verPerfilActivo } from '../api/fichas.ts'
import { mensajeError } from '../api/peticiones.ts'
import { contar, contarHecho } from '../formato.ts'
import { Aviso } from './Mensajes.tsx'
import Ventana from './Ventana.tsx'

type Props = {
  clientaId: number
  cerrar: () => void
  quitado: (ficha: Ficha) => void
}

/** Confirma que se le quita el perfil y explica qué pasa con lo que ya ha hecho. */
function QuitarPerfil({ clientaId, cerrar, quitado }: Props) {
  const [actual, setActual] = useState<PerfilActivo | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let vigente = true
    verPerfilActivo(clientaId)
      .then((datos) => vigente && setActual(datos))
      .catch(
        (e) =>
          vigente &&
          setError(
            mensajeError(
              e,
              'No se ha podido consultar su recorrido.',
              'Cierra la ventana y vuelve a intentarlo.',
            ),
          ),
      )
    return () => {
      vigente = false
    }
  }, [clientaId])

  async function quitar() {
    if (!actual) return
    setEnviando(true)
    setError('')
    try {
      quitado(await quitarPerfil(clientaId, actual))
    } catch (e) {
      // Puede haberse quitado aunque la respuesta no llegue.
      setError(
        mensajeError(
          e,
          'No sabemos si se ha quitado.',
          'Recarga la página para comprobarlo.',
        ),
      )
      setEnviando(false)
    }
  }

  return (
    <Ventana titulo="¿Quitar el perfil?" cerrar={cerrar} bloqueada={enviando}>
      {!actual && !error && <p role="status">Consultando su recorrido…</p>}
      {actual && <QuePasa actual={actual} />}
      {error && (
        <p className="alerta" role="alert">
          {error}
        </p>
      )}
      <div className="botones">
        <button type="button" className="boton-secundario" disabled={enviando} onClick={cerrar}>
          Cancelar
        </button>
        <button type="button" className="boton" disabled={!actual || enviando} onClick={quitar}>
          {enviando ? 'Quitando…' : 'Quitar perfil'}
        </button>
      </div>
    </Ventana>
  )
}

function QuePasa({ actual }: { actual: PerfilActivo }) {
  const sinRevisar = actual.documentos_pendientes
  const hecho = contarHecho(actual)

  return (
    <>
      <p>
        <strong>{actual.perfil}</strong>
      </p>
      {hecho === '' ? (
        <p>
          Todavía no ha hecho ningún paso ni ha entregado documentos, así que su recorrido se
          borrará.
        </p>
      ) : (
        <p>
          Ya tiene {hecho}. Se conservarán en este recorrido, que quedará cerrado, pero no pasarán a
          otro perfil. Si le vuelves a asignar este, podrá seguir donde lo dejó.
        </p>
      )}
      {sinRevisar > 0 && (
        <Aviso>
          Tiene {contar(sinRevisar, 'documento', 'documentos')} sin revisar. Mientras no tenga este
          perfil, no se {sinRevisar === 1 ? 'podrá' : 'podrán'} revisar.
        </Aviso>
      )}
      <p>Después podrás cambiar su programa y sus países, y asignarle otro perfil.</p>
    </>
  )
}

export default QuitarPerfil
