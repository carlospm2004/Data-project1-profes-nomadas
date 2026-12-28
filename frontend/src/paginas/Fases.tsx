import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { contarPasos } from '../api/contenidos.ts'
import { borrarFase, contarPerfiles, type FaseResumen, listarFases } from '../api/fases.ts'
import { mensajeError } from '../api/peticiones.ts'
import Confirmar from '../componentes/Confirmar.tsx'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Filtros from '../componentes/Filtros.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import Tabla from '../componentes/Tabla.tsx'
import { coincide, contarFiltradas, contiene, opcionesDe, useFiltros } from '../filtros.ts'

const COMUN = '-' // no puede ser el nombre de un país

/** Listado de fases: los bloques de pasos con los que se montan los perfiles. */
function Fases() {
  const [fases, setFases] = useState<FaseResumen[] | null>(null)
  const [error, setError] = useState(false)
  const { filtros, cambiar, limpiar } = useFiltros('fases', { buscar: '', pais: '' })
  const [aviso, setAviso] = useState<string | null>(null)
  const [paraBorrar, setParaBorrar] = useState<FaseResumen | null>(null)

  useEffect(() => {
    listarFases()
      .then(setFases)
      .catch(() => setError(true))
  }, [])

  async function borrar(fase: FaseResumen) {
    setAviso(null)
    try {
      await borrarFase(fase.id)
      setFases((actuales) => actuales?.filter((f) => f.id !== fase.id) ?? null)
    } catch (e) {
      setAviso(mensajeError(e, 'No se ha podido borrar.'))
    }
  }

  const vistas =
    fases?.filter(
      (f) => contiene(f.nombre, filtros.buscar) && coincide(f.pais ?? COMUN, filtros.pais),
    ) ?? []
  const sinUsar = vistas.filter((f) => f.total_perfiles === 0).length

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Fases</h1>
          <p>Una fase agrupa pasos y puede formar parte de varios perfiles.</p>
        </div>
        <Link className="boton" to="/fases/nueva">
          <Icono nombre="mas" /> Añadir fase
        </Link>
      </header>

      {aviso && (
        <p className="alerta" role="alert">
          {aviso}
        </p>
      )}
      {error && (
        <MensajeError>
          No se han podido cargar las fases. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {!error && !fases && <Cargando>Cargando fases…</Cargando>}
      {fases?.length === 0 && <SinDatos>Todavía no hay fases. Añade la primera.</SinDatos>}

      {fases && fases.length > 0 && (
        <>
          <Filtros
            filtros={filtros}
            cambiar={cambiar}
            limpiar={limpiar}
            buscar="Nombre de la fase"
            desplegables={[
              {
                campo: 'pais',
                nombre: 'País',
                opciones: [[COMUN, 'Comunes'], ...opcionesDe(fases.flatMap((f) => f.pais ?? []))],
              },
            ]}
          >
            {contarFiltradas(vistas.length, fases.length, 'fase', 'fases')}
            {sinUsar > 0 && ` · ${sinUsar} sin usar en ningún perfil`}
          </Filtros>
          {vistas.length === 0 ? (
            <SinDatos>
              Ninguna fase coincide con estos filtros. Prueba a cambiarlos o límpialos.
            </SinDatos>
          ) : (
            <Tabla nombre="Listado de fases" columnas={['Fase', 'País', 'Pasos', 'Se usa en', '']}>
              {vistas.map((fase) => (
                <tr key={fase.id}>
                  <td className="principal">
                    <strong>{fase.nombre}</strong>
                  </td>
                  <td>
                    <Etiqueta color={fase.pais ? 'azul' : 'crema'}>{fase.pais ?? 'Común'}</Etiqueta>
                  </td>
                  <td className="sin-cortes">{contarPasos(fase.total_pasos)}</td>
                  <td className="sin-cortes">
                    {fase.total_perfiles === 0 ? 'Sin usar' : contarPerfiles(fase.total_perfiles)}
                  </td>
                  <td>
                    <div className="acciones">
                      {/* Si la usa algún perfil, la API no deja borrarla. */}
                      {fase.total_perfiles === 0 && (
                        <button
                          type="button"
                          className="boton-secundario boton-pequeno"
                          onClick={() => setParaBorrar(fase)}
                        >
                          Borrar
                        </button>
                      )}
                      <Link className="enlace" to={`/fases/${fase.id}`}>
                        Ver fase <Icono nombre="ir" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </Tabla>
          )}
        </>
      )}

      {paraBorrar && (
        <Confirmar
          titulo="¿Borrar la fase?"
          accion="Borrar la fase"
          confirmar={() => borrar(paraBorrar)}
          cerrar={() => setParaBorrar(null)}
        >
          Se borrarán «{paraBorrar.nombre}» y sus pasos. No se puede deshacer.
        </Confirmar>
      )}
    </div>
  )
}

export default Fases
