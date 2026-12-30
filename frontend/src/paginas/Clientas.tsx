import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  type Avance,
  type Clienta,
  conRetraso,
  listarClientas,
  NOMBRE_RITMO,
  nombreCompleto,
  type PasoEnCurso,
  plazo,
} from '../api/clientas.ts'
import { NOMBRE_ESTADO } from '../api/paises.ts'
import AsignarPerfil from '../componentes/AsignarPerfil.tsx'
import BarraProgreso from '../componentes/BarraProgreso.tsx'
import Etiqueta, { EtiquetaEstado } from '../componentes/Etiqueta.tsx'
import Filtros from '../componentes/Filtros.tsx'
import Icono from '../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import Semaforo from '../componentes/Semaforo.tsx'
import Tabla from '../componentes/Tabla.tsx'
import { coincide, contarFiltradas, contiene, opcionesDe, useFiltros } from '../filtros.ts'
import { conMayuscula } from '../formato.ts'
import './Clientas.css'

const SIN_RESPONSABLE = '-' // no puede ser el nombre de nadie

const SIN_FILTROS = {
  buscar: '',
  programa: '',
  destino: '',
  estado: '',
  responsable: '',
  ritmo: '',
  retraso: '',
  perfil: '',
}

function pasaFiltros(clienta: Clienta, filtros: typeof SIN_FILTROS) {
  return (
    contiene(nombreCompleto(clienta), filtros.buscar) &&
    coincide(clienta.programa, filtros.programa) &&
    coincide(clienta.destino, filtros.destino) &&
    coincide(clienta.estado, filtros.estado) &&
    coincide(clienta.responsable ?? SIN_RESPONSABLE, filtros.responsable) &&
    coincide(clienta.avance.ritmo?.resultado, filtros.ritmo) &&
    coincide(clienta.avance.pasos_en_curso.some(conRetraso) ? 'si' : 'no', filtros.retraso) &&
    coincide(clienta.perfil ? 'con' : 'sin', filtros.perfil)
  )
}

function Clientas() {
  const [clientas, setClientas] = useState<Clienta[] | null>(null)
  const [error, setError] = useState(false)

  // Los filtros de un enlace se aplican y se quitan de la dirección, para que al volver
  // de una ficha manden los últimos elegidos.
  const [pedidos, setPedidos] = useSearchParams()
  const { filtros, cambiar, limpiar } = useFiltros('clientas', SIN_FILTROS, pedidos)
  const hayPedidos = pedidos.size > 0
  useEffect(() => {
    if (hayPedidos) setPedidos({}, { replace: true })
  }, [hayPedidos, setPedidos])
  const [seleccion, setSeleccion] = useState<Clienta | null>(null)
  const [aviso, setAviso] = useState('')

  function actualizarPerfil(perfil: string, tareas: number) {
    if (!seleccion) return
    setClientas((lista) => lista?.map((c) => c.id === seleccion.id ? { ...c, perfil } : c) ?? null)
    setSeleccion(null)
    const creadas = tareas === 1 ? 'Se creó una tarea.' : `Se crearon ${tareas} tareas.`
    setAviso(`Perfil asignado. ${tareas === 0 ? 'Sigue donde lo dejó.' : creadas}`)
    // Ya tiene un paso actual. Si no se puede pedir, el perfil está asignado igualmente
    listarClientas().then(setClientas, () => {})
  }

  useEffect(() => {
    let vigente = true
    listarClientas()
      .then((datos) => vigente && setClientas(datos))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [])

  const vistas = clientas?.filter((c) => pasaFiltros(c, filtros)) ?? []

  return (
    <div className="pagina pagina-clientas">
      <header className="cabecera-pagina">
        <div>
          <h1>Clientas</h1>
          <p>Consulta el paso actual de cada profe y abre su ficha o su recorrido.</p>
        </div>
        <Link className="boton" to="/clientas/nueva">
          <Icono nombre="mas" /> Nueva clienta
        </Link>
      </header>

      {error && (
        <MensajeError>
          No se han podido cargar las clientas. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {!error && !clientas && <Cargando>Cargando clientas…</Cargando>}
      {clientas?.length === 0 && <SinDatos>Todavía no hay clientas.</SinDatos>}
      {aviso && (
        <div role="status">
          <Aviso>{aviso}</Aviso>
        </div>
      )}
      {seleccion && (
        <AsignarPerfil clienta={seleccion} cerrar={() => setSeleccion(null)} guardar={actualizarPerfil} />
      )}

      {clientas && clientas.length > 0 && (
        <>
          <Filtros
            filtros={filtros}
            cambiar={cambiar}
            limpiar={limpiar}
            buscar="Nombre de la clienta"
            desplegables={[
              {
                campo: 'programa',
                nombre: 'Programa',
                opciones: opcionesDe(clientas.map((c) => c.programa), conMayuscula),
              },
              {
                campo: 'destino',
                nombre: 'Destino',
                opciones: opcionesDe(clientas.map((c) => c.destino)),
              },
              { campo: 'estado', nombre: 'Estado', opciones: Object.entries(NOMBRE_ESTADO) },
              {
                campo: 'responsable',
                nombre: 'Responsable',
                opciones: [
                  ...opcionesDe(clientas.flatMap((c) => c.responsable ?? [])),
                  [SIN_RESPONSABLE, 'Sin responsable'],
                ],
              },
              { campo: 'ritmo', nombre: 'Ritmo', opciones: Object.entries(NOMBRE_RITMO) },
              {
                campo: 'retraso',
                nombre: 'Plazo',
                opciones: [
                  ['si', 'Con retraso'],
                  ['no', 'Sin retraso'],
                ],
              },
              {
                campo: 'perfil',
                nombre: 'Perfil',
                opciones: [
                  ['con', 'Con perfil'],
                  ['sin', 'Sin perfil'],
                ],
              },
            ]}
          >
            {contarFiltradas(vistas.length, clientas.length, 'clienta', 'clientas')}
          </Filtros>
          {vistas.length === 0 ? (
            <SinDatos>
              Ninguna clienta coincide con estos filtros. Prueba a cambiarlos o límpialos.
            </SinDatos>
          ) : (
            <Tabla
              nombre="Listado de clientas"
              columnas={['Clienta', 'Programa', 'Destino', 'Estado', 'Paso actual', 'Avance', 'Ritmo', '']}
            >
              {vistas.map((c) => (
                <tr key={c.id}>
                  <td className="principal nombre-clienta">
                    <strong>{nombreCompleto(c)}</strong>
                    <p className="nota">{c.responsable ?? 'Sin responsable'}</p>
                  </td>
                  <td>
                    <Etiqueta color="lila">{conMayuscula(c.programa)}</Etiqueta>
                  </td>
                  <td>{c.destino}</td>
                  <td>
                    <EtiquetaEstado estado={c.estado} />
                  </td>
                  <td>
                    {!c.perfil && enMarcha(c) ? (
                      <button
                        className="boton-secundario boton-pequeno"
                        type="button"
                        onClick={() => {
                          setAviso('')
                          setSeleccion(c)
                        }}
                      >
                        Asignar perfil
                      </button>
                    ) : (
                      <PasoActual clienta={c} />
                    )}
                  </td>
                  <td>
                    <AvanceClienta avance={c.avance} />
                  </td>
                  <td>{c.avance.ritmo ? <Semaforo ritmo={c.avance.ritmo.resultado} /> : '—'}</td>
                  <td>
                    <div className="acciones">
                      <Link className="enlace" to={`/clientas/${c.id}`}>
                        Ver ficha
                      </Link>
                      <Link className="enlace" to={`/clientas/${c.id}/recorrido`}>
                        Ver recorrido <Icono nombre="ir" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </Tabla>
          )}
        </>
      )}
    </div>
  )
}

const enMarcha = ({ estado }: Clienta) => estado === 'activa' || estado === 'pausada'

/** En qué paso está y si va con retraso. Son varios si tiene fases a la vez. */
function PasoActual({ clienta }: { clienta: Clienta }) {
  const { pasos_en_curso: pasos, pasos_hechos, pasos_total } = clienta.avance
  if (pasos_total === 0) return '—'
  if (pasos.length === 0) {
    if (pasos_hechos === pasos_total) return 'Recorrido terminado'
    return enMarcha(clienta) ? '—' : 'Recorrido cerrado'
  }
  return (
    <ul className="pasos-actuales">
      {pasos.map((paso) => (
        <li key={paso.tarea_id}>
          {paso.nombre}
          {clienta.estado === 'pausada' ? (
            <p className="nota">En pausa</p>
          ) : (
            <p className={conRetraso(paso) ? 'nota con-retraso' : 'nota'}>{comoVa(paso)}</p>
          )}
        </li>
      ))}
    </ul>
  )
}

/** "60 días · 30 previstos · Con retraso". Si ya entregó, espera al equipo. */
const comoVa = (paso: PasoEnCurso) =>
  [plazo(paso), paso.por_revisar ? 'Por revisar' : conRetraso(paso) && 'Con retraso']
    .filter(Boolean)
    .join(' · ')

function AvanceClienta({ avance: { pasos_hechos, pasos_total } }: { avance: Avance }) {
  if (pasos_total === 0) return '—'
  return (
    <div className="avance-clienta">
      <BarraProgreso partes={[pasos_hechos / pasos_total]} />
      <strong>
        {pasos_hechos}/{pasos_total}
      </strong>
    </div>
  )
}

export default Clientas
