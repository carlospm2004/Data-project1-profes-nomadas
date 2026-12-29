import { type ChangeEvent, useRef, useState } from 'react'
import { type Tarea } from '../../api/clientas.ts'
import { FORMATOS, formatearTamano, MAXIMO_MB } from '../../api/contenidos.ts'
import { type Documento, entregar, ultimaEntrega } from '../../api/documentos.ts'
import { ErrorApi, mensajeError } from '../../api/peticiones.ts'
import Icono from '../../componentes/Icono.tsx'

type Props = {
  tarea: Tarea
  ultima: Documento | null
  sePuede: boolean
  texto: string // el del botón
  principal: boolean // si es lo que le toca ahora
  cambiar: (ultima: Documento | null) => void
}

/** Botón para elegir un fichero. Antes de enviarlo se ve cuál es, porque luego no se cambia. */
function SubirDocumento({ tarea, ultima, sePuede, texto, principal, cambiar }: Props) {
  const campo = useRef<HTMLInputElement>(null)
  const [fichero, setFichero] = useState<File | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  function elegir(e: ChangeEvent<HTMLInputElement>) {
    const elegido = e.target.files?.[0]
    if (!elegido) return
    e.target.value = '' // para poder elegir otra vez el mismo
    const cabe = elegido.size <= MAXIMO_MB * 1024 * 1024
    setFichero(cabe ? elegido : null)
    setError(cabe ? '' : `«${elegido.name}» supera el máximo de ${MAXIMO_MB} MB. Elige otro.`)
  }

  async function enviar(elegido: File) {
    setEnviando(true)
    setError('')
    try {
      cambiar(await entregar(tarea.id, elegido))
      setFichero(null)
    } catch (e) {
      // Puede haber llegado aunque se cortara la conexión, o haberlo enviado desde otro sitio
      const guardada = await ultimaEntrega(tarea.id).catch(() => ultima)
      const hayOtra = guardada?.id !== ultima?.id
      const seCorto = !(e instanceof ErrorApi) || e.estado >= 500
      if (hayOtra) {
        cambiar(guardada)
        setFichero(null)
      }
      if (!hayOtra || !seCorto) {
        setError(mensajeError(e, 'No hemos podido enviar tu documento.'))
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      {sePuede && (
        <>
          <input
            ref={campo}
            type="file"
            hidden
            aria-label={`Fichero para «${tarea.nombre}»`}
            accept={FORMATOS.documento}
            onChange={elegir}
          />
          {fichero ? (
            <div className="por-enviar">
              <p>
                <strong>{fichero.name}</strong>{' '}
                <span className="nota">{formatearTamano(fichero.size)}</span>
              </p>
              <p className="nota">
                Cuando lo envíes, no podrás cambiarlo hasta que lo hayamos revisado.
              </p>
              <button
                type="button"
                className="boton"
                disabled={enviando}
                onClick={() => enviar(fichero)}
              >
                {enviando ? 'Enviando…' : 'Enviar'}
              </button>
              <button
                type="button"
                className="boton-secundario"
                disabled={enviando}
                onClick={() => campo.current?.click()}
              >
                Elegir otro
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className={principal ? 'boton' : 'boton-secundario'}
                onClick={() => campo.current?.click()}
              >
                <Icono nombre="subir" /> {texto}
              </button>
              <p className="nota">PDF, Word o foto, de hasta {MAXIMO_MB} MB.</p>
            </>
          )}
        </>
      )}
      {error && (
        <p className="alerta" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

export default SubirDocumento
