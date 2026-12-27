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
import { QUIEN } from './quien.ts'

const CUANTOS_DESPUES = 2

/**
 * Qué tiene que hacer ahora la profe y qué viene después. No enseña ningún tiempo, ni el
 * «¿Voy bien?»: hasta la #66 no se puede saber en qué pasos quiere el admin que los vea.
 */
function Inicio() {
  const { recorrido } = usePortal()
  const [progreso, setProgreso] = useState<Progreso | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    verProgreso(PROFE_ID)
      .then(setProgreso)
      .catch(() => setError(true))
  }, [])

  // Sin pasos que hacer, no hace falta esperar al progreso
  const final = mensajeFinal(recorrido)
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
      {ahora.length > 0 && <ListaPasos titulo="También ahora" tareas={ahora} />}
      {despues.length > 0 && (
        <ListaPasos titulo="Después" tareas={despues}>
          <Link className="enlace" to="/profe/proceso">
            Ver todo <Icono nombre="ir" />
          </Link>
        </ListaPasos>
      )}
    </>
  )
}

/** Lo que se dice si no hay ningún paso que hacer; vacío si lo hay. */
function mensajeFinal(recorrido: Recorrido) {
  if (recorrido.fases.length === 0) {
    return <p className="nota">Cuando esté listo, aquí verás tu próximo paso.</p>
  }
  if (!avance(recorrido).faseActual) {
    return <p>¡Enhorabuena! Ya no te queda ningún paso por hacer.</p>
  }
  if (recorrido.fecha_fin) return <p>Tu recorrido ya está cerrado. Si tienes dudas, escríbenos.</p>
  return null
}

const rechazo = ({ avisos }: Progreso, tarea: Tarea) =>
  avisos.find((aviso) => aviso.tarea_id === tarea.id && aviso.tipo === 'documento_rechazado')

/**
 * El próximo paso es uno solo: primero un documento que corregir, luego lo que le toca a ella y,
 * si no, lo que esté en marcha. Con fases a la vez puede haber más pasos en curso.
 */
function ordenarPasos({ fases }: Recorrido, progreso: Progreso) {
  const tareas = fases.flatMap((fase) => fase.tareas)
  const prioridad = (tarea: Tarea) =>
    rechazo(progreso, tarea) ? 0 : tarea.depende_de === 'profe' ? 1 : 2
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

function ProximoPaso({ tarea, progreso }: { tarea: Tarea; progreso: Progreso }) {
  const rechazado = rechazo(progreso, tarea)
  // En pausa no hay avisos: no se le pide que haga nada
  const disponible = progreso.avisos.some((aviso) => aviso.tarea_id === tarea.id)
  return (
    <section className="proximo-paso">
      <p className="nota">Tu próximo paso</p>
      <div className="titulo-tarjeta">
        <h2>{tarea.nombre}</h2>
        <Etiqueta color="azul">{QUIEN[tarea.depende_de]}</Etiqueta>
      </div>
      {rechazado ? (
        <Aviso>
          <strong>Hay que corregir tu documento</strong>
          <p>{rechazado.comentario ?? 'Escríbenos y te contamos qué falta.'}</p>
        </Aviso>
      ) : (
        (disponible || tarea.depende_de !== 'profe') && <p>{NOTA[tarea.depende_de]}</p>
      )}
      <Link className="boton" to={`/profe/proceso/${tarea.id}`}>
        Ver el paso
      </Link>
    </section>
  )
}

type PropsLista = {
  titulo: string
  tareas: Tarea[]
  children?: ReactNode // a la derecha del título
}

function ListaPasos({ titulo, tareas, children }: PropsLista) {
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
              <p className="nota">{QUIEN[tarea.depende_de]}</p>
            </div>
            <Icono nombre="siguiente" />
          </li>
        ))}
      </ul>
    </section>
  )
}

export default Inicio
