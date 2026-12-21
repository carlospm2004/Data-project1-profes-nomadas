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
import IconoTipo from '../componentes/IconoTipo.tsx'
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

  function filtrar(nuevo: TipoContenido | '') {
    if (nuevo === tipo) return
    setError(null)
    setContenidos(null)
    setTipo(nuevo)
  }

  const sinUsar = contenidos?.filter((c) => c.pasos === 0).length ?? 0

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Contenidos</h1>
          <p>Los vídeos, documentos y enlaces que se usan en los pasos de los recorridos.</p>
        </div>
        <Link className="boton" to="/contenidos/nuevo">
          Añadir contenido <span aria-hidden="true">→</span>
        </Link>
      </header>

      <div className="filtros" role="group" aria-label="Filtrar por tipo">
        <button type="button" aria-pressed={tipo === ''} onClick={() => filtrar('')}>
          Todos
        </button>
        {(Object.entries(NOMBRE_TIPO) as [TipoContenido, string][]).map(([valor, nombre]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={tipo === valor}
            onClick={() => filtrar(valor)}
          >
            {nombre}s
          </button>
        ))}
      </div>

      {aviso && (
        <p className="alerta" role="alert">
          {aviso}
        </p>
      )}

      <section className="tarjeta">
        {contenidos && contenidos.length > 0 && (
          <p className="subtitulo-tarjeta recuento">
            {contenidos.length === 1 ? '1 contenido' : `${contenidos.length} contenidos`}
            {sinUsar > 0 && ` · ${sinUsar} sin usar en ningún paso`}
          </p>
        )}
        {error && (
          <p className="estado error" role="alert">
            {error}
          </p>
        )}
        {!error && !contenidos && <p className="estado">Cargando contenidos…</p>}
        {contenidos && contenidos.length === 0 && (
          <p className="estado">
            {tipo
              ? `Todavía no hay ${NOMBRE_TIPO[tipo].toLowerCase()}s.`
              : 'Todavía no hay contenidos. Añade el primero.'}
          </p>
        )}
        {contenidos && contenidos.length > 0 && (
          <div className="tabla-envoltorio">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Contenido</th>
                  <th scope="col">Detalle</th>
                  <th scope="col">Se usa en</th>
                  <th scope="col">
                    <span className="visualmente-oculto">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {contenidos.map((contenido) => (
                  <Fragment key={contenido.id}>
                    <tr>
                      <td>
                        <div className="titulo-con-icono">
                          <IconoTipo tipo={contenido.tipo} />
                          <div>
                            <Link to={`/contenidos/${contenido.id}`}>{contenido.titulo}</Link>
                            <div className="nota">{NOMBRE_TIPO[contenido.tipo]}</div>
                          </div>
                        </div>
                      </td>
                      <td className="detalle">
                        {contenido.tipo === 'enlace'
                          ? contenido.url_externa
                          : [
                              formatearDuracion(contenido.duracion_seg),
                              formatearTamano(contenido.tamano_bytes),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                      </td>
                      <td>
                        {contenido.pasos === 0 ? (
                          <span className="etiqueta gris">Sin usar</span>
                        ) : (
                          <button
                            type="button"
                            className="etiqueta lila chip-boton"
                            aria-expanded={desplegado === contenido.id}
                            onClick={() =>
                              setDesplegado(desplegado === contenido.id ? null : contenido.id)
                            }
                          >
                            {contarPasos(contenido.pasos)} {desplegado === contenido.id ? '▴' : '▾'}
                          </button>
                        )}
                      </td>
                      <td className="acciones">
                        <a
                          className="boton-enlace"
                          href={contenido.url_externa ?? urlFichero(contenido.id)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Ver
                        </a>
                        <Link className="boton-enlace" to={`/contenidos/${contenido.id}`}>
                          Editar
                        </Link>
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
                        <td colSpan={4}>
                          <UsosContenido contenidoId={contenido.id} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default Contenidos
