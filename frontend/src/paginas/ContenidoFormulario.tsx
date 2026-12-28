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
import { mensajeCarga, mensajeError } from '../api/peticiones.ts'
import Icono from '../componentes/Icono.tsx'
import IconoTipo from '../componentes/IconoTipo.tsx'
import { Cargando, MensajeError } from '../componentes/Mensajes.tsx'
import UsosContenido from '../componentes/UsosContenido.tsx'
import VerFichero from '../componentes/VerFichero.tsx'
import { olvidarFiltros } from '../filtros.ts'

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
      .catch((e) => setError(mensajeCarga(e, 'No se ha podido cargar el contenido.')))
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
      if (esNuevo) olvidarFiltros('contenidos')
      navegar('/contenidos')
    } catch (e) {
      setError(mensajeError(e, 'No se ha podido guardar.'))
    } finally {
      setGuardando(false)
    }
  }

  const volver = (
    <Link className="enlace volver" to="/contenidos">
      <Icono nombre="volver" /> Volver a contenidos
    </Link>
  )

  if (!esNuevo && !actual) {
    return (
      <div className="pagina">
        <div>{volver}</div>
        {error ? <MensajeError>{error}</MensajeError> : <Cargando />}
      </div>
    )
  }

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          {volver}
          <h1>{esNuevo ? 'Añadir contenido' : 'Editar contenido'}</h1>
          <p>
            {esNuevo
              ? 'Sube un vídeo o un documento, o guarda un enlace, para usarlo en los pasos.'
              : 'Cambia el título o sustituye el fichero. El tipo no se puede cambiar.'}
          </p>
        </div>
      </header>

      <div className="rejilla">
        <form className="tarjeta formulario" onSubmit={guardar}>
          {esNuevo ? (
            <fieldset className="selector-tipo">
              <legend>Tipo</legend>
              {(Object.entries(NOMBRE_TIPO) as [TipoContenido, string][]).map(([valor, nombre]) => (
                <label key={valor}>
                  <input
                    type="radio"
                    name="tipo"
                    value={valor}
                    checked={tipo === valor}
                    onChange={() => {
                      setTipo(valor)
                      setFichero(null)
                    }}
                  />
                  <IconoTipo tipo={valor} />
                  {nombre}
                </label>
              ))}
            </fieldset>
          ) : (
            <div className="campo">
              Tipo
              <div className="con-icono">
                <IconoTipo tipo={tipo} />
                {NOMBRE_TIPO[tipo]}
              </div>
            </div>
          )}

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
            <div className="fichero-actual">
              <span className="nota">Fichero actual</span>
              <strong>
                {[formatearDuracion(actual.duracion_seg), formatearTamano(actual.tamano_bytes)]
                  .filter(Boolean)
                  .join(' · ')}
              </strong>
              <VerFichero
                url={urlFichero(actual.id)}
                titulo={actual.titulo}
                siFalta="Elige otro en «Sustituir el fichero» y guarda."
                className="enlace"
              >
                Ver
              </VerFichero>
            </div>
          )}

          {error && (
            <p className="alerta" role="alert">
              {error}
            </p>
          )}

          <div className="botones">
            <Link className="boton-secundario" to="/contenidos">
              Cancelar
            </Link>
            <button type="submit" className="boton" disabled={guardando}>
              <Icono nombre="hecho" /> {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>

        {actual && (
          <section className="tarjeta">
            <div className="titulo-tarjeta">
              <h2>Dónde se usa</h2>
            </div>
            <p className="nota">
              {actual.pasos > 0
                ? `En ${contarPasos(actual.pasos)}. Mientras se use, no se puede borrar.`
                : 'Todavía no está en ningún paso.'}
            </p>
            {actual.pasos > 0 && <UsosContenido contenidoId={actual.id} />}
          </section>
        )}
      </div>
    </div>
  )
}

export default ContenidoFormulario
