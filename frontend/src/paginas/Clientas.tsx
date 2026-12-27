import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { type Avance, type Clienta, listarClientas, type PasoEnCurso } from '../api/clientas.ts'
import AsignarPerfil from '../componentes/AsignarPerfil.tsx'
import BarraProgreso from '../componentes/BarraProgreso.tsx'
import Etiqueta, { EtiquetaEstado } from '../componentes/Etiqueta.tsx'
import Icono from '../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import Semaforo from '../componentes/Semaforo.tsx'
import Tabla from '../componentes/Tabla.tsx'
import { conMayuscula, contarDias } from '../formato.ts'
import './Clientas.css'

function Clientas() {
  const [clientas, setClientas] = useState<Clienta[] | null>(null)
  const [error, setError] = useState(false)

  const [seleccion, setSeleccion] = useState<Clienta | null>(null)
  const [aviso, setAviso] = useState('')

  function actualizarPerfil(perfil: string, tareas: number) {
    if (!seleccion) return
    setClientas((lista) => lista?.map((c) => c.id === seleccion.id ? { ...c, perfil } : c) ?? null)
    setSeleccion(null)
    setAviso(`Perfil asignado. ${tareas === 1 ? 'Se creó una tarea.' : `Se crearon ${tareas} tareas.`}`)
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

  const conPerfil = clientas?.filter((c) => c.perfil !== null).length ?? 0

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
          <p className="nota">
            {clientas.length === 1 ? '1 clienta' : `${clientas.length} clientas`} · {conPerfil} con
            perfil · {clientas.length - conPerfil} sin perfil
          </p>
          <Tabla
            nombre="Listado de clientas"
            columnas={['Clienta', 'Programa', 'Destino', 'Estado', 'Paso actual', 'Avance', 'Ritmo', '']}
          >
            {clientas.map((c) => (
              <tr key={c.id}>
                <td className="principal nombre-clienta">
                  <strong>{[c.nombre, c.apellidos].filter(Boolean).join(' ') || 'Sin nombre'}</strong>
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
            <p className={paso.dias_retraso ? 'nota con-retraso' : 'nota'}>{plazo(paso)}</p>
          )}
        </li>
      ))}
    </ul>
  )
}

/** "60 días · 30 previstos · Con retraso". */
function plazo({ dias, dias_esperados, dias_retraso }: PasoEnCurso): string {
  return [
    dias !== null && contarDias(dias),
    dias_esperados !== null && `${dias_esperados} previstos`,
    !!dias_retraso && 'Con retraso',
  ]
    .filter(Boolean)
    .join(' · ')
}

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
