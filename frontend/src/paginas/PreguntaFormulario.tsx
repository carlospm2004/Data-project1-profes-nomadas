import { type FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { mensajeError } from '../api/peticiones.ts'
import {
  agruparPorFase,
  borrarPregunta,
  crearPregunta,
  type DatosPregunta,
  editarPregunta,
  listarPasos,
  listarPreguntas,
  type PasoElegible,
  type Pregunta,
} from '../api/preguntas.ts'
import Confirmar from '../componentes/Confirmar.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError } from '../componentes/Mensajes.tsx'
import { olvidarFiltros } from '../filtros.ts'

type Cargado = { preguntas: Pregunta[]; pasos: PasoElegible[] }

/** Alta (/preguntas/nueva) y edición (/preguntas/:id) de una pregunta frecuente. */
function PreguntaFormulario() {
  const { id } = useParams()
  const [cargado, setCargado] = useState<Cargado | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    // Hacen falta todas las preguntas para saber cuántas posiciones hay en cada sitio.
    Promise.all([listarPreguntas(), listarPasos()])
      .then(([preguntas, pasos]) => setCargado({ preguntas, pasos }))
      .catch(() => setError(true))
  }, [])

  const actual = cargado?.preguntas.find((p) => p.id === Number(id))
  const noExiste = cargado && id !== undefined && !actual

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <Link className="enlace volver" to="/preguntas">
            <Icono nombre="volver" /> Volver a preguntas
          </Link>
          <h1>{id === undefined ? 'Añadir pregunta' : 'Editar pregunta'}</h1>
          <p>Escribe la respuesta y elige dónde la verán las profes.</p>
        </div>
      </header>

      {error && (
        <MensajeError>
          No se ha podido cargar el formulario. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {noExiste && (
        <MensajeError>Esta pregunta ya no existe. Vuelve a preguntas y elige otra.</MensajeError>
      )}
      {!error && !cargado && <Cargando />}
      {cargado && !noExiste && <Formulario key={id} actual={actual} {...cargado} />}
    </div>
  )
}

const VACIA: DatosPregunta = { pregunta: '', respuesta: '', activa: true, paso_id: null, orden: 1 }

/** Cuántas posiciones hay en un sitio, contando la de esta pregunta. */
function contarPosiciones(preguntas: Pregunta[], pasoId: number | null, actual?: Pregunta) {
  return preguntas.filter((p) => p.paso_id === pasoId && p.id !== actual?.id).length + 1
}

/** La posición que tendría sin elegir ninguna: la suya o, en un sitio nuevo, la última. */
function posicionInicial(preguntas: Pregunta[], pasoId: number | null, actual?: Pregunta) {
  return actual && actual.paso_id === pasoId
    ? actual.orden
    : contarPosiciones(preguntas, pasoId, actual)
}

/** Lo que ha cambiado, para no pisar lo que otra persona haya guardado mientras tanto. */
function leerCambios(datos: DatosPregunta, actual: Pregunta): Partial<DatosPregunta> {
  const campos = ['pregunta', 'respuesta', 'activa', 'paso_id'] as const
  return Object.fromEntries(
    campos.filter((campo) => datos[campo] !== actual[campo]).map((campo) => [campo, datos[campo]]),
  )
}

function Formulario({ actual, preguntas, pasos }: Cargado & { actual?: Pregunta }) {
  const navegar = useNavigate()
  const [datos, setDatos] = useState<DatosPregunta>(
    actual ?? { ...VACIA, orden: contarPosiciones(preguntas, null) },
  )
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [borrando, setBorrando] = useState(false)

  const cambiar = (cambios: Partial<DatosPregunta>) => setDatos({ ...datos, ...cambios })
  const posiciones = contarPosiciones(preguntas, datos.paso_id, actual)

  function cambiarSitio(valor: string) {
    const paso_id = valor === '' ? null : Number(valor)
    cambiar({ paso_id, orden: posicionInicial(preguntas, paso_id, actual) })
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setError(null)
    setGuardando(true)
    const { pregunta, respuesta, activa, paso_id, orden } = datos
    // Sin orden, la API la deja donde está o, en un sitio nuevo, la última.
    const posicion = orden === posicionInicial(preguntas, paso_id, actual) ? {} : { orden }
    try {
      if (actual) await editarPregunta(actual.id, { ...leerCambios(datos, actual), ...posicion })
      else {
        await crearPregunta({ pregunta, respuesta, activa, paso_id, ...posicion })
        olvidarFiltros('preguntas')
      }
      navegar('/preguntas')
    } catch (e) {
      setError(mensajeError(e, 'No se ha podido guardar.'))
      setGuardando(false)
    }
  }

  async function borrar(pregunta: Pregunta) {
    setError(null)
    try {
      await borrarPregunta(pregunta.id)
      navegar('/preguntas')
    } catch (e) {
      setError(mensajeError(e, 'No se ha podido borrar.'))
    }
  }

  return (
    <>
      <form className="tarjeta formulario" onSubmit={guardar}>
        <label>
          Pregunta
          <input
            required
            value={datos.pregunta}
            onChange={(e) => cambiar({ pregunta: e.target.value })}
          />
        </label>
        <label>
          Respuesta
          <textarea
            required
            rows={5}
            value={datos.respuesta}
            onChange={(e) => cambiar({ respuesta: e.target.value })}
          />
        </label>

        <div className="campos-en-linea">
          <label>
            Dónde aparece
            <select value={datos.paso_id ?? ''} onChange={(e) => cambiarSitio(e.target.value)}>
              <option value="">General</option>
              {/* Un paso quitado no se puede elegir, pero la pregunta puede seguir en él. */}
              {actual?.paso_retirado && (
                <option value={actual.paso_id!}>{actual.paso} (quitado)</option>
              )}
              {agruparPorFase(pasos).map(([fase, susPasos]) => (
                <optgroup key={fase} label={fase}>
                  {susPasos.map((paso) => (
                    <option key={paso.id} value={paso.id}>
                      {paso.nombre}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <small>Una general la ven todas; la de un paso, quienes lo tengan.</small>
          </label>
          <label>
            Posición
            <select
              value={datos.orden}
              onChange={(e) => cambiar({ orden: Number(e.target.value) })}
            >
              {Array.from({ length: posiciones }, (_, i) => i + 1).map((posicion) => (
                <option key={posicion} value={posicion}>
                  {posicion} de {posiciones}
                </option>
              ))}
            </select>
            <small>Las demás se recolocan solas.</small>
          </label>
        </div>

        <label className="casilla">
          <input
            type="checkbox"
            checked={datos.activa}
            onChange={(e) => cambiar({ activa: e.target.checked })}
          />
          Visible para las profes
        </label>

        {error && (
          <p className="alerta" role="alert">
            {error}
          </p>
        )}

        <div className="botones">
          {actual && (
            <button
              type="button"
              className="boton-secundario peligro boton-borrar"
              disabled={guardando}
              onClick={() => setBorrando(true)}
            >
              Borrar pregunta
            </button>
          )}
          <Link className="boton-secundario" to="/preguntas">
            Cancelar
          </Link>
          <button type="submit" className="boton" disabled={guardando}>
            <Icono nombre="hecho" /> {guardando ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>

      {actual && borrando && (
        <Confirmar
          titulo="¿Borrar la pregunta?"
          accion="Borrar la pregunta"
          confirmar={() => borrar(actual)}
          cerrar={() => setBorrando(false)}
        >
          Se borrará «{actual.pregunta}». No se puede deshacer. Si solo quieres que las profes no la
          vean, puedes ocultarla.
        </Confirmar>
      )}
    </>
  )
}

export default PreguntaFormulario
