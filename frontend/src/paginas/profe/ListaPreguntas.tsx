import Icono from '../../componentes/Icono.tsx'
import './ListaPreguntas.css'

type Props = {
  preguntas: { id: number; pregunta: string; respuesta: string; paso?: string | null }[]
  abiertas?: boolean // si se ven las respuestas sin pulsar
}

/** Preguntas frecuentes en el portal: al pulsar una se ve su respuesta y, si lo trae, su paso. */
function ListaPreguntas({ preguntas, abiertas = false }: Props) {
  return (
    <div className="preguntas-portal">
      {preguntas.map(({ id, pregunta, respuesta, paso }) => (
        <details key={id} open={abiertas}>
          <summary>
            <div>
              <h3>{pregunta}</h3>
              {paso && <span className="nota">{paso}</span>}
            </div>
            <Icono nombre="abajo" />
          </summary>
          <p>{respuesta}</p>
        </details>
      ))}
    </div>
  )
}

export default ListaPreguntas
