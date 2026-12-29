import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  borrarContenido,
  type Contenido,
  contarPasos,
  detalle,
  listarContenidos,
  NOMBRE_TIPO,
  urlFichero,
} from '../api/contenidos.ts'
import { mensajeError } from '../api/peticiones.ts'
import Confirmar from '../componentes/Confirmar.tsx'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Filtros from '../componentes/Filtros.tsx'
import Icono from '../componentes/Icono.tsx'
import IconoTipo from '../componentes/IconoTipo.tsx'
import { Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import Tabla from '../componentes/Tabla.tsx'
import UsosContenido from '../componentes/UsosContenido.tsx'
import VerFichero from '../componentes/VerFichero.tsx'
import { coincide, contarFiltradas, contiene, useFiltros } from '../filtros.ts'
import './Contenidos.css'

const SIN_FILTROS = { buscar: '', tipo: '', uso: '' }

function Contenidos() {
  const { filtros, cambiar, limpiar } = useFiltros('contenidos', SIN_FILTROS)
  const [contenidos, setContenidos] = useState<Contenido[] | null>(null)
  const [error, setError] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [paraBorrar, setParaBorrar] = useState<Contenido | null>(null)
  // Contenido cuya lista de pasos está desplegada (solo uno a la vez).
  const [desplegado, setDesplegado] = useState<number | null>(null)

  useEffect(() => {
    let vigente = true
    listarContenidos()
      .then((datos) => vigente && setContenidos(datos))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [])

  async function borrar(contenido: Contenido) {
    setAviso(null)
    try {
      await borrarContenido(contenido.id)
      setContenidos((actuales) => actuales?.filter((c) => c.id !== contenido.id) ?? null)
    } catch (e) {
      // Por ejemplo, un 409 porque lo usa algún paso: la API dice cuáles.
      setAviso(mensajeError(e, 'No se ha podido borrar.'))
    }
  }

  const vistos =
    contenidos?.filter(
      (c) =>
        contiene(c.titulo, filtros.buscar) &&
        coincide(c.tipo, filtros.tipo) &&
        coincide(c.pasos > 0 ? 'si' : 'no', filtros.uso),
    ) ?? []
  const sinUsar = vistos.filter((c) => c.pasos === 0).length

  return (
    <div className="pagina pagina-contenidos">
      <header className="cabecera-pagina">
        <div>
          <h1>Contenidos</h1>
          <p>Gestiona los vídeos, documentos y enlaces que aparecen en los recorridos.</p>
        </div>
        <Link className="boton" to="/contenidos/nuevo">
          <Icono nombre="mas" /> Añadir contenido
        </Link>
      </header>

      {aviso && (
        <p className="alerta" role="alert">
          {aviso}
        </p>
      )}
      {error && (
        <MensajeError>
          No se han podido cargar los contenidos. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {!error && !contenidos && <Cargando>Cargando contenidos…</Cargando>}
      {contenidos?.length === 0 && (
        <SinDatos>Todavía no hay contenidos. Añade el primero.</SinDatos>
      )}

      {contenidos && contenidos.length > 0 && (
        <Filtros
          filtros={filtros}
          cambiar={cambiar}
          limpiar={limpiar}
          buscar="Título del contenido"
          desplegables={[
            {
              campo: 'tipo',
              nombre: 'Tipo',
              opciones: Object.entries(NOMBRE_TIPO).map(([valor, texto]) => [valor, `${texto}s`]),
            },
            {
              campo: 'uso',
              nombre: 'Uso',
              opciones: [
                ['si', 'En algún paso'],
                ['no', 'Sin usar'],
              ],
            },
          ]}
        >
          {contarFiltradas(vistos.length, contenidos.length, 'contenido', 'contenidos')}
          {sinUsar > 0 && ` · ${sinUsar} sin usar en ningún paso`}
        </Filtros>
      )}
      {contenidos && contenidos.length > 0 && vistos.length === 0 && (
        <SinDatos>
          Ningún contenido coincide con estos filtros. Prueba a cambiarlos o límpialos.
        </SinDatos>
      )}
      {vistos.length > 0 && (
        <Tabla nombre="Listado de contenidos" columnas={['Contenido', 'Detalle', 'Se usa en', 'Acciones']}>
          {vistos.map((contenido) => (
            <Fragment key={contenido.id}>
              <tr>
                <td className="principal">
                  <div className="con-icono">
                    <IconoTipo tipo={contenido.tipo} />
                    <div>
                      <strong>{contenido.titulo}</strong>
                      <p className="nota">
                        {NOMBRE_TIPO[contenido.tipo]}
                        {detalle(contenido) && (
                          <span className="detalle-corto"> · {detalle(contenido)}</span>
                        )}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="detalle">
                  {detalle(contenido)}
                </td>
                <td>
                  {contenido.pasos === 0 ? (
                    <Etiqueta>Sin usar</Etiqueta>
                  ) : (
                    <button
                      type="button"
                      className="etiqueta"
                      aria-expanded={desplegado === contenido.id}
                      onClick={() => setDesplegado(desplegado === contenido.id ? null : contenido.id)}
                    >
                      {contarPasos(contenido.pasos)}
                      <Icono nombre={desplegado === contenido.id ? 'arriba' : 'abajo'} />
                    </button>
                  )}
                </td>
                <td>
                  <div className="acciones a-la-izquierda">
                    {contenido.url_externa ? (
                      <a
                        className="boton-secundario boton-pequeno"
                        href={contenido.url_externa}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icono nombre="ojo" /> Ver
                      </a>
                    ) : (
                      <VerFichero
                        url={urlFichero(contenido.id)}
                        titulo={contenido.titulo}
                        siFalta="Para volver a subirlo, pulsa «Editar»."
                        className="boton-secundario boton-pequeno"
                      >
                        <Icono nombre="ojo" /> Ver
                      </VerFichero>
                    )}
                    <Link className="boton-secundario boton-pequeno" to={`/contenidos/${contenido.id}`}>
                      <Icono nombre="editar" /> Editar
                    </Link>
                    {/* Si se usa en algún paso, la API no deja borrarlo. */}
                    {contenido.pasos === 0 && (
                      <button
                        type="button"
                        className="boton-secundario boton-pequeno"
                        onClick={() => setParaBorrar(contenido)}
                      >
                        Borrar
                      </button>
                    )}
                  </div>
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
        </Tabla>
      )}

      {paraBorrar && (
        <Confirmar
          titulo="¿Borrar el contenido?"
          accion="Borrar el contenido"
          confirmar={() => borrar(paraBorrar)}
          cerrar={() => setParaBorrar(null)}
        >
          Se borrará «{paraBorrar.titulo}». No se puede deshacer.
        </Confirmar>
      )}
    </div>
  )
}

export default Contenidos
