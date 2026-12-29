import { type ReactNode, useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  avance,
  type Progreso,
  type Recorrido,
  type Tarea,
  verProgreso,
} from '../../api/clientas.ts'
import Etiqueta from '../../componentes/Etiqueta.tsx'
import Icono from '../../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError } from '../../componentes/Mensajes.tsx'
import TarjetaViaje from '../../zonas/TarjetaViaje.tsx'
import { usePortal } from '../../zonas/usePortal.ts'
import { PROFE_ID } from '../../zonas/usuarios.ts'
import './Inicio.css'
import { aQuienLeToca, EN_REVISION, enRevision, QUIEN } from './quien.ts'
import TiempoPaso from './TiempoPaso.tsx'
import VoyBien from './VoyBien.tsx'

const CUANTOS_DESPUES = 2
const CORREGIR = 'Hay que corregir tu documento'
const CON_RETRASO = 'Está tardando más de lo previsto'

/**
 * Qué tiene que hacer ahora la profe, si va bien y qué viene después. Los tiempos solo salen
 * en los pasos en los que el admin lo ha elegido: de los demás, la API no los manda.
 */
function Inicio() {
  const { recorrido } = usePortal()
  const [progreso, setProgreso] = useState<Progreso | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    verProgreso(PROFE_ID, 'profe')
      .then(setProgreso)
      .catch(() => setError(true))
  }, [])

  const final = mensajeFinal(recorrido, progreso)
  if (final) return <TarjetaViaje recorrido={recorrido}>{final}</TarjetaViaje>
  if (!progreso) {
    return (
      <>
        <TarjetaViaje recorrido={recorrido} />
        {error ? (
          <MensajeError>
            No hemos podido cargar tu próximo paso. Vuelve a intentarlo recargando la página.
          </MensajeError>
        ) : (
          <Cargando>Cargando tu próximo paso…</Cargando>
        )}
      </>
    )
  }

  const { proximo, ahora, despues } = ordenarPasos(recorrido, progreso)
  return (
    <>
      <TarjetaViaje recorrido={recorrido}>
        {proximo && <ProximoPaso tarea={proximo} progreso={progreso} />}
      </TarjetaViaje>
      {progreso.estado === 'pausada' && (
        <Aviso>
          <strong>Tu recorrido está en pausa</strong>
          <p>Cuando quieras retomarlo, escríbenos.</p>
        </Aviso>
      )}
      <VoyBien ritmo={progreso.ritmo} />
      {ahora.length > 0 && <ListaPasos titulo="También ahora" tareas={ahora} progreso={progreso} />}
      {despues.length > 0 && (
        <ListaPasos titulo="Después" tareas={despues} progreso={progreso}>
          <Link className="enlace" to="/profe/proceso">
            Ver todo <Icono nombre="ir" />
          </Link>
        </ListaPasos>
      )}
    </>
  )
}

/** Lo que se dice si no hay ningún paso que hacer; vacío si lo hay o si aún no se sabe. */
function mensajeFinal(recorrido: Recorrido, progreso: Progreso | null) {
  if (recorrido.fases.length === 0) {
    return <p className="nota">Cuando esté listo, aquí verás tu próximo paso.</p>
  }
  if (!avance(recorrido).faseActual) {
    return <p>¡Enhorabuena! Ya no te queda ningún paso por hacer.</p>
  }
  if (!progreso) return null
  // Una colocada ha terminado, aunque le queden pasos sin marcar
  if (progreso.estado === 'colocada') return <p>¡Enhorabuena por tu trabajo!</p>
  if (recorrido.fecha_fin || progreso.estado === 'baja') {
    return <p>Tu recorrido ya está cerrado. Si tienes dudas, escríbenos.</p>
  }
  return null
}

const rechazo = ({ avisos }: Progreso, tarea: Tarea) =>
  avisos.find((aviso) => aviso.tarea_id === tarea.id && aviso.tipo === 'documento_rechazado')

const conRetraso = ({ avisos }: Progreso, tarea: Tarea) =>
  avisos.some((aviso) => aviso.tarea_id === tarea.id && aviso.tipo === 'paso_con_retraso')

/**
 * El próximo paso es uno solo: primero un documento que corregir, luego lo que le toca a ella y,
 * si no, lo que esté en marcha, como un documento que falta revisar. Con fases a la vez puede
 * haber más pasos en curso.
 */
function ordenarPasos({ fases }: Recorrido, progreso: Progreso) {
  const tareas = fases.flatMap((fase) => fase.tareas)
  const prioridad = (tarea: Tarea) =>
    rechazo(progreso, tarea) ? 0 : tarea.depende_de === 'profe' && !enRevision(tarea) ? 1 : 2
  const enMarcha = tareas
    .filter((tarea) => tarea.estado === 'en_curso' || rechazo(progreso, tarea))
    .sort((a, b) => prioridad(a) - prioridad(b))
  const pendientes = tareas.filter(
    (tarea) => tarea.estado === 'pendiente' && !enMarcha.includes(tarea),
  )
  const [proximo, ...ahora] = enMarcha.length > 0 ? enMarcha : pendientes.splice(0, 1)
  return { proximo, ahora, despues: pendientes.slice(0, CUANTOS_DESPUES) }
}

const NOTA: Record<Tarea['depende_de'], string> = {
  profe: 'Ya puedes hacerlo.',
  equipo: 'No tienes que hacer nada por ahora.',
  externo: 'Cuando esté, márcalo como hecho.',
}

const AYUDA: Record<Tarea['depende_de'], string> = {
  profe: 'Si necesitas ayuda, escríbenos.',
  equipo: 'Estamos en ello. Si tienes dudas, escríbenos.',
  externo: 'Si no tienes noticias, escríbenos.',
}

/** Un documento no se marca: el paso se completa al aceptarlo el equipo. */
const nota = ({ tipo, depende_de }: Tarea) =>
  tipo === 'subir' && depende_de === 'externo' ? 'Cuando lo tengas, súbelo.' : NOTA[depende_de]

function ProximoPaso({ tarea, progreso }: { tarea: Tarea; progreso: Progreso }) {
  const rechazado = rechazo(progreso, tarea)
  // El rechazo es más reciente: el recorrido puede haberse cargado antes de que lo revisaran
  const revisando = !rechazado && enRevision(tarea)
  const retrasado = !rechazado && !revisando && conRetraso(progreso, tarea)
  // En pausa no se le pide que haga nada. Si le toca a ella, la API avisa cuando ya puede hacerlo.
  const conNota =
    progreso.estado === 'activa' &&
    (revisando ||
      tarea.depende_de !== 'profe' ||
      progreso.avisos.some((aviso) => aviso.tarea_id === tarea.id))
  return (
    <section className="proximo-paso">
      <p className="nota">Tu próximo paso</p>
      <div className="titulo-tarjeta">
        <h2>{tarea.nombre}</h2>
        <Etiqueta color={revisando ? 'amarilla' : 'azul'}>
          {revisando ? EN_REVISION : QUIEN[tarea.depende_de]}
        </Etiqueta>
      </div>
      <TiempoPaso tarea={tarea} />
      {rechazado && (
        <Aviso>
          <strong>{CORREGIR}</strong>
          <p>{rechazado.comentario || 'Escríbenos y te contamos qué falta.'}</p>
        </Aviso>
      )}
      {retrasado && (
        <Aviso>
          <strong>{CON_RETRASO}</strong>
          <p>{AYUDA[tarea.depende_de]}</p>
        </Aviso>
      )}
      {!rechazado && !retrasado && conNota && <p>{revisando ? NOTA.equipo : nota(tarea)}</p>}
      <Link className="boton" to={`/profe/proceso/${tarea.id}`}>
        Ver el paso
      </Link>
    </section>
  )
}

type PropsLista = {
  titulo: string
  tareas: Tarea[]
  progreso: Progreso
  children?: ReactNode // a la derecha del título
}

function ListaPasos({ titulo, tareas, progreso, children }: PropsLista) {
  return (
    <section className="tarjeta lista-pasos">
      <div className="titulo-tarjeta">
        <h2>{titulo}</h2>
        {children}
      </div>
      <ul className="tareas">
        {tareas.map((tarea) => (
          <li key={tarea.id}>
            <span className={`marca ${tarea.estado}`} />
            <div>
              <Link className="abrir-paso" to={`/profe/proceso/${tarea.id}`}>
                {tarea.nombre}
              </Link>
              <p className="nota">
                {rechazo(progreso, tarea)
                  ? CORREGIR
                  : [aQuienLeToca(tarea), conRetraso(progreso, tarea) && CON_RETRASO]
                      .filter(Boolean)
                      .join(' · ')}
              </p>
            </div>
            <Icono nombre="siguiente" />
          </li>
        ))}
      </ul>
    </section>
  )
}

export default Inicio
