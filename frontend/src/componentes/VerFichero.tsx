import { type ReactNode, useState } from 'react'
import { comprobarFichero, ErrorApi } from '../api/peticiones.ts'
import Ventana from './Ventana.tsx'

type Props = {
  url: string // la del fichero en la API, que tiene que responder también a HEAD
  titulo: string
  siFalta: string // qué puede hacer quien lo abre si el fichero no está
  className?: string
  children: ReactNode
}

/**
 * Botón que abre un fichero en otra pestaña o, si es un Word, lo descarga. Si no se puede,
 * lo explica en una ventana. Con un enlace directo se vería la respuesta de la API.
 */
function VerFichero({ url, titulo, siFalta, className, children }: Props) {
  const [error, setError] = useState('')
  const [abriendo, setAbriendo] = useState(false)

  async function abrir() {
    setAbriendo(true)
    // La pestaña se abre antes de preguntar a la API: después, Safari la bloquearía.
    const pestana = window.open('', '_blank')
    try {
      const { seDescarga } = await comprobarFichero(url)
      if (seDescarga) {
        // Con la pestaña abierta se quedaría en blanco. Al descargar no se sale de la pantalla.
        pestana?.close()
        descargar(url)
      } else if (pestana) pestana.location.href = url
      else setError('El navegador ha bloqueado la pestaña. Permite las ventanas emergentes.')
    } catch (e) {
      pestana?.close()
      setError(
        e instanceof ErrorApi && e.estado === 404
          ? `«${titulo}» no está disponible. ${siFalta}`
          : `No se ha podido abrir «${titulo}». Vuelve a intentarlo en un momento.`,
      )
    } finally {
      setAbriendo(false)
    }
  }

  return (
    <>
      <button type="button" className={className} disabled={abriendo} onClick={abrir}>
        {children}
      </button>
      {error && (
        <Ventana titulo="No se puede abrir el fichero" cerrar={() => setError('')}>
          <p role="alert">{error}</p>
          <div className="botones">
            <button type="button" className="boton" onClick={() => setError('')}>
              Cerrar
            </button>
          </div>
        </Ventana>
      )}
    </>
  )
}

function descargar(url: string) {
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.click()
}

export default VerFichero
