import { type FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  type Contenido,
  contarPasos,
  crearContenido,
  editarContenido,
  FORMATOS,
  formatearDuracion,
  formatearTamano,
  MAXIMO_MB,
  NOMBRE_TIPO,
  type TipoContenido,
  urlFichero,
  verContenido,
} from '../api/contenidos.ts'
import UsosContenido from '../componentes/UsosContenido.tsx'

/** Alta (/contenidos/nuevo) y edición (/contenidos/:id) de un contenido. */
function ContenidoFormulario() {
  const { id } = useParams()
  const esNuevo = id === undefined
  const navegar = useNavigate()

  const [actual, setActual] = useState<Contenido | null>(null)
  const [tipo, setTipo] = useState<TipoContenido>('documento')
  const [titulo, setTitulo] = useState('')
  const [url, setUrl] = useState('')
  const [fichero, setFichero] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (esNuevo) return
    verContenido(Number(id))
      .then((contenido) => {
        setActual(contenido)
        setTipo(contenido.tipo)
        setTitulo(contenido.titulo)
        setUrl(contenido.url_externa ?? '')
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se ha podido cargar.'))
  }, [esNuevo, id])

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setError(null)
    if (fichero && fichero.size > MAXIMO_MB * 1024 * 1024) {
      setError(`El fichero supera el máximo de ${MAXIMO_MB} MB.`)
      return
    }

    const datos = new FormData()
    if (esNuevo) datos.append('tipo', tipo)
    datos.append('titulo', titulo)
    if (tipo === 'enlace') datos.append('url_externa', url)
    if (fichero) datos.append('fichero', fichero)

    setGuardando(true)
    try {
      if (esNuevo) await crearContenido(datos)
      else await editarContenido(Number(id), datos)
      navegar('/contenidos')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar.')
    } finally {
      setGuardando(false)
    }
  }

  if (!esNuevo && !actual) {
    return error ? <p role="alert">{error}</p> : <p>Cargando…</p>
  }

  return (
    <>
      <h1>{esNuevo ? 'Añadir contenido' : 'Editar contenido'}</h1>

      <form className="formulario" onSubmit={guardar}>
        <label>
          Tipo
          {esNuevo ? (
            <select
              value={tipo}
              onChange={(e) => {
                setTipo(e.target.value as TipoContenido)
                setFichero(null)
              }}
            >
              {Object.entries(NOMBRE_TIPO).map(([valor, nombre]) => (
                <option key={valor} value={valor}>
                  {nombre}
                </option>
              ))}
            </select>
          ) : (
            <span>{NOMBRE_TIPO[tipo]}</span>
          )}
        </label>

        <label>
          Título
          <input required value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </label>

        {tipo === 'enlace' ? (
          <label>
            URL
            <input
              required
              type="url"
              placeholder="https://…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
        ) : (
          <label>
            {esNuevo ? 'Fichero' : 'Sustituir el fichero (opcional)'}
            <input
              // Al cambiar de tipo se vacía el fichero elegido.
              key={tipo}
              type="file"
              required={esNuevo}
              accept={FORMATOS[tipo]}
              onChange={(e) => setFichero(e.target.files?.[0] ?? null)}
            />
            <small>
              {tipo === 'video' ? 'Solo MP4; la duración se lee del vídeo.' : 'PDF, Word, PNG o JPG.'}{' '}
              Máximo {MAXIMO_MB} MB.
            </small>
          </label>
        )}

        {actual?.tiene_fichero && (
          <p>
            Fichero actual:{' '}
            <a href={urlFichero(actual.id)} target="_blank" rel="noreferrer">
              ver
            </a>{' '}
            ({[formatearDuracion(actual.duracion_seg), formatearTamano(actual.tamano_bytes)]
              .filter(Boolean)
              .join(' · ')}
            )
          </p>
        )}

        {error && (
          <p className="alerta" role="alert">
            {error}
          </p>
        )}

        <div className="botones">
          <button type="submit" className="boton" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          <Link to="/contenidos">Cancelar</Link>
        </div>
      </form>

      {actual && (
        <section className="seccion">
          <h2>Dónde se usa{actual.pasos > 0 && ` (${contarPasos(actual.pasos)})`}</h2>
          <UsosContenido contenidoId={actual.id} />
        </section>
      )}
    </>
  )
}

export default ContenidoFormulario
