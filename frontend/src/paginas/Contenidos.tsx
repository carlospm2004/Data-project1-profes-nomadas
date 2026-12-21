import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  borrarContenido,
  type Contenido,
  contarPasos,
  formatearDuracion,
  formatearTamano,
  listarContenidos,
  NOMBRE_TIPO,
  type TipoContenido,
  urlFichero,
} from '../api/contenidos.ts'
import UsosContenido from '../componentes/UsosContenido.tsx'

function Contenidos() {
  const [tipo, setTipo] = useState<TipoContenido | ''>('')
  const [contenidos, setContenidos] = useState<Contenido[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  // Contenido cuya lista de pasos está desplegada (solo uno a la vez).
  const [desplegado, setDesplegado] = useState<number | null>(null)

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
              <th scope="col">Se usa en</th>
              <th scope="col">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {contenidos.map((contenido) => (
              <Fragment key={contenido.id}>
                <tr>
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
                  <td>
                    {contenido.pasos === 0 ? (
                      <span className="nota">Ningún paso</span>
                    ) : (
                      <button
                        type="button"
                        className="boton-enlace sin-cortes"
                        aria-expanded={desplegado === contenido.id}
                        onClick={() => setDesplegado(desplegado === contenido.id ? null : contenido.id)}
                      >
                        {contarPasos(contenido.pasos)} {desplegado === contenido.id ? '▴' : '▾'}
                      </button>
                    )}
                  </td>
                  <td className="acciones">
                    <a
                      href={contenido.url_externa ?? urlFichero(contenido.id)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Ver
                    </a>
                    <button
                      type="button"
                      className="boton-enlace"
                      // Si se usa en algún paso, la API no deja borrarlo: se avisa antes.
                      disabled={contenido.pasos > 0}
                      title={
                        contenido.pasos > 0
                          ? `Se usa en ${contarPasos(contenido.pasos)}; quítalo de ellos para poder borrarlo.`
                          : undefined
                      }
                      onClick={() => borrar(contenido)}
                    >
                      Borrar
                    </button>
                  </td>
                </tr>
                {desplegado === contenido.id && (
                  <tr className="fila-desplegada">
                    <td colSpan={5}>
                      <UsosContenido contenidoId={contenido.id} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

export default Contenidos
