import { type ReactNode, useState } from 'react'
import { comprobarFichero, urlFichero } from '../api/contenidos.ts'
import { ErrorApi } from '../api/peticiones.ts'
import Ventana from './Ventana.tsx'

type Props = {
  contenido: { id: number; titulo: string }
  siFalta: string // qué puede hacer quien lo abre si el fichero no está
  className?: string
  children: ReactNode
}

/**
 * Botón que abre el fichero de un contenido en otra pestaña. Si no se puede,
 * lo explica en una ventana. Con un enlace directo se vería la respuesta de la API.
 */
function VerFichero({ contenido, siFalta, className, children }: Props) {
  const [error, setError] = useState('')
  const [abriendo, setAbriendo] = useState(false)

  async function abrir() {
    setAbriendo(true)
    // La pestaña se abre antes de preguntar a la API: después, Safari la bloquearía.
    const pestana = window.open('', '_blank')
    try {
      await comprobarFichero(contenido.id)
      if (pestana) pestana.location.href = urlFichero(contenido.id)
      else setError('El navegador ha bloqueado la pestaña. Permite las ventanas emergentes.')
    } catch (e) {
      pestana?.close()
      setError(
        e instanceof ErrorApi && e.estado === 404
          ? `«${contenido.titulo}» no está disponible. ${siFalta}`
          : `No se ha podido abrir «${contenido.titulo}». Vuelve a intentarlo en un momento.`,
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

export default VerFichero
