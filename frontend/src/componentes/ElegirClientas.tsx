import { type ReactNode, useState } from 'react'
import { type Clienta } from '../api/clientas.ts'
import { ErrorApi, mensajeError } from '../api/peticiones.ts'
import { conMayuscula } from '../formato.ts'
import './ElegirClientas.css'
import Etiqueta from './Etiqueta.tsx'
import { Aviso } from './Mensajes.tsx'
import Ventana from './Ventana.tsx'

type Elegible = { id: number; nombre: string }

type Props<C extends Elegible> = {
  titulo: string
  clientas: C[]
  listado: Clienta[] // para decir su programa y por dónde va
  porQueNo?: (clienta: C) => string | false // por qué no se puede marcar
  detalle?: (clienta: C) => string | false // qué tiene de particular
  accion: (marcadas: number) => string // lo que hace el botón
  siNinguna: string // qué pasa si no se marca a nadie
  queFallo: string
  enviar: (ids: number[]) => Promise<void>
  cerrar: () => void
  children: ReactNode // qué ha cambiado
}

const VER_AL_DIA = 'Cancela y vuelve a intentarlo para ver la lista al día.'

/** Pregunta qué clientas reciben un cambio. Empieza sin ninguna marcada. */
function ElegirClientas<C extends Elegible>(props: Props<C>) {
  const { titulo, clientas, listado, porQueNo, detalle, accion, siNinguna, queFallo } = props
  const { enviar, cerrar, children } = props
  const [marcadas, setMarcadas] = useState<number[]>([])
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  const posibles = clientas.filter((c) => !porQueNo?.(c)).map((c) => c.id)
  const todas = posibles.length > 0 && marcadas.length === posibles.length

  const cambiar = (id: number) =>
    setMarcadas((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]))

  async function guardar() {
    setEnviando(true)
    setError('')
    try {
      await enviar(marcadas)
    } catch (e) {
      const mensaje = mensajeError(e, queFallo)
      // Lo normal es que alguna haya avanzado con la ventana abierta
      const listaVieja = e instanceof ErrorApi && e.estado === 422
      setError(listaVieja ? `${mensaje} ${VER_AL_DIA}` : mensaje)
      setEnviando(false)
    }
  }

  return (
    <Ventana titulo={titulo} cerrar={cerrar} bloqueada={enviando} ancha>
      <p>{children}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!enviando) void guardar()
        }}
      >
        <fieldset className="elegir-clientas" disabled={enviando}>
          <legend className="visualmente-oculto">Clientas</legend>
          <div className="casilla marcar-todas">
            <input
              id="marcar-todas"
              type="checkbox"
              checked={todas}
              disabled={posibles.length === 0}
              ref={(casilla) => {
                if (casilla) casilla.indeterminate = marcadas.length > 0 && !todas
              }}
              onChange={() => setMarcadas(todas ? [] : posibles)}
            />
            <label className="texto" htmlFor="marcar-todas">
              <strong>Marcar todas</strong>
            </label>
            <span role="status">
              <Etiqueta color="azul">
                {marcadas.length} de {posibles.length}{' '}
                {posibles.length === 1 ? 'seleccionada' : 'seleccionadas'}
              </Etiqueta>
            </span>
          </div>
          <ul>
            {clientas.map((clienta) => {
              const motivo = porQueNo?.(clienta)
              const programa = listado.find((c) => c.id === clienta.id)?.programa
              return (
                <li key={clienta.id}>
                  <label className={motivo ? 'casilla fija' : 'casilla'}>
                    <input
                      type="checkbox"
                      checked={marcadas.includes(clienta.id)}
                      disabled={!!motivo}
                      onChange={() => cambiar(clienta.id)}
                    />
                    <span className="texto">
                      <strong>{clienta.nombre}</strong>
                      <Detalle>{porDondeVa(listado.find((c) => c.id === clienta.id))}</Detalle>
                      <Detalle>{detalle?.(clienta)}</Detalle>
                      <Detalle>{motivo}</Detalle>
                    </span>
                    {programa && <Etiqueta color="lila">{conMayuscula(programa)}</Etiqueta>}
                  </label>
                </li>
              )
            })}
          </ul>
        </fieldset>
        {marcadas.length === 0 && <Aviso>{siNinguna}</Aviso>}
        {error && (
          <p className="alerta" role="alert">
            {error}
          </p>
        )}
        <div className="botones">
          <button type="button" className="boton-secundario" disabled={enviando} onClick={cerrar}>
            Cancelar
          </button>
          <button type="submit" className="boton" disabled={enviando}>
            {enviando ? 'Guardando…' : accion(marcadas.length)}
          </button>
        </div>
      </form>
    </Ventana>
  )
}

function Detalle({ children }: { children: ReactNode }) {
  return children ? <span className="nota detalle">{children}</span> : null
}

function porDondeVa(clienta?: Clienta): string {
  if (!clienta) return ''
  const { pasos_en_curso, pasos_hechos, pasos_total } = clienta.avance
  if (pasos_en_curso.length > 0)
    return `Ahora · ${pasos_en_curso.map((paso) => paso.nombre).join(' y ')}`
  return pasos_total > 0 && pasos_hechos === pasos_total ? 'Ha terminado su recorrido' : ''
}

export default ElegirClientas
