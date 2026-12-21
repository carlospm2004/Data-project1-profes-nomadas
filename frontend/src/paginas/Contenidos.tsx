import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  borrarContenido,
  type Contenido,
  formatearDuracion,
  formatearTamano,
  listarContenidos,
  NOMBRE_TIPO,
  type TipoContenido,
  urlFichero,
} from '../api/contenidos.ts'

function Contenidos() {
  const [tipo, setTipo] = useState<TipoContenido | ''>('')
  const [contenidos, setContenidos] = useState<Contenido[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    listarContenidos(tipo || undefined)
      .then((datos) => vigente && setContenidos(datos))
      .catch(
        () =>
          vigente &&
          setError(
            'No se han podido cargar los contenidos. Comprueba que el backend y la base de datos están encendidos.',
          ),
      )
    return () => {
      vigente = false
    }
  }, [tipo])

  async function borrar(contenido: Contenido) {
    if (!window.confirm(`¿Borrar "${contenido.titulo}"? No se puede deshacer.`)) return
    setAviso(null)
    try {
      await borrarContenido(contenido.id)
      setContenidos((actuales) => actuales?.filter((c) => c.id !== contenido.id) ?? null)
    } catch (e) {
      // Por ejemplo, un 409 porque lo usa algún paso: la API dice cuáles.
      setAviso(e instanceof Error ? e.message : 'No se ha podido borrar.')
    }
  }

  return (
    <>
      <div className="titulo-con-accion">
        <h1>Contenidos</h1>
        <Link className="boton" to="/contenidos/nuevo">
          Añadir contenido
        </Link>
      </div>

      <label className="filtro">
        Tipo{' '}
        <select
          value={tipo}
          onChange={(e) => {
            setContenidos(null)
            setTipo(e.target.value as TipoContenido | '')
          }}
        >
          <option value="">Todos</option>
          {Object.entries(NOMBRE_TIPO).map(([valor, nombre]) => (
            <option key={valor} value={valor}>
              {nombre}
            </option>
          ))}
        </select>
      </label>

      {aviso && (
        <p className="alerta" role="alert">
          {aviso}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!error && !contenidos && <p>Cargando…</p>}
      {contenidos && contenidos.length === 0 && <p>No hay contenidos de este tipo.</p>}
      {contenidos && contenidos.length > 0 && (
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Título</th>
              <th scope="col">Tipo</th>
              <th scope="col">Detalle</th>
              <th scope="col">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {contenidos.map((contenido) => (
              <tr key={contenido.id}>
                <td>
                  <Link to={`/contenidos/${contenido.id}`}>{contenido.titulo}</Link>
                </td>
                <td>{NOMBRE_TIPO[contenido.tipo]}</td>
                <td className="detalle">
                  {contenido.tipo === 'enlace'
                    ? contenido.url_externa
                    : [formatearDuracion(contenido.duracion_seg), formatearTamano(contenido.tamano_bytes)]
                        .filter(Boolean)
                        .join(' · ')}
                </td>
                <td className="acciones">
                  <a
                    href={contenido.url_externa ?? urlFichero(contenido.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Ver
                  </a>
                  <button type="button" className="boton-enlace" onClick={() => borrar(contenido)}>
                    Borrar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

export default Contenidos
