import { type ReactNode } from 'react'
import { avance, contarHechas, type FaseRecorrido, type Tarea } from '../api/clientas.ts'
import Etiqueta from './Etiqueta.tsx'
import './FasesRecorrido.css'
import Icono from './Icono.tsx'

type Props = {
  fases: FaseRecorrido[]
  /** Lo que se escribe de cada tarea, al lado de su marca. */
  children: (tarea: Tarea) => ReactNode
}

/** Las fases de un recorrido, que se despliegan para ver sus tareas. La usan el panel y el portal. */
function FasesRecorrido({ fases, children }: Props) {
  const { actuales, partes } = avance({ fases })
  return (
    <div className="fases-recorrido">
      {fases.map((fase, posicion) => (
        <Fase
          key={fase.id}
          fase={fase}
          numero={fase.orden ?? posicion + 1}
          paralelas={fases.filter(
            (f) => f.id !== fase.id && f.orden !== null && f.orden === fase.orden,
          )}
          terminada={partes[posicion] === 1}
          actual={actuales.includes(fase)}
        >
          {children}
        </Fase>
      ))}
    </div>
  )
}

type PropsFase = {
  fase: FaseRecorrido
  numero: number
  paralelas: FaseRecorrido[]
  terminada: boolean
  actual: boolean
  children: Props['children']
}

/** Las fases actuales salen abiertas: son varias si van en paralelo. */
function Fase({ fase, numero, paralelas, terminada, actual, children }: PropsFase) {
  const { hechas, total } = contarHechas(fase.tareas)
  return (
    <details className="tarjeta fase-recorrido" open={actual}>
      <summary>
        <span className={`disco pequeno ${terminada ? 'verde' : ''}`}>
          {terminada ? <Icono nombre="hecho" /> : numero}
        </span>
        <span className="lista-texto">
          <h3>{fase.nombre}</h3>
          {paralelas.length > 0 && (
            <span className="nota">
              A la vez que {paralelas.map((f) => `«${f.nombre}»`).join(' y ')}
            </span>
          )}
        </span>
        {terminada && <Etiqueta color="verde">Completada</Etiqueta>}
        {actual && <Etiqueta color="amarilla">Ahora</Etiqueta>}
        <strong className="nota">
          {hechas}/{total}
        </strong>
        <Icono nombre="abajo" />
      </summary>
      <ul className="tareas">
        {fase.tareas.map((tarea) => (
          <li key={tarea.id}>
            <span className={`marca ${tarea.estado}`}>
              {tarea.estado === 'hecha' && <Icono nombre="hecho" />}
            </span>
            {children(tarea)}
          </li>
        ))}
      </ul>
    </details>
  )
}

export default FasesRecorrido
