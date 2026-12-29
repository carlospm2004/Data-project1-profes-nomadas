import { type FormEvent, useState } from 'react'
import { type Contenido } from '../api/contenidos.ts'
import {
  type DatosPaso,
  type DependeDe,
  type Hito,
  NOMBRE_DEPENDE_DE,
  NOMBRE_TIPO_PASO,
  type Paso,
  type TipoPaso,
} from '../api/fases.ts'
import { mensajeError } from '../api/peticiones.ts'

type Props = {
  paso?: Paso // si no viene, es un paso nuevo
  contenidos: Contenido[]
  hitos: Hito[]
  onGuardar: (datos: DatosPaso) => Promise<void>
  onCancelar: () => void
}

/** Formulario de un paso, para añadirlo a una fase o editarlo. */
function PasoFormulario({ paso, contenidos, hitos, onGuardar, onCancelar }: Props) {
  const [nombre, setNombre] = useState(paso?.nombre ?? '')
  const [tipo, setTipo] = useState<TipoPaso>(paso?.tipo ?? 'marcar')
  const [dependeDe, setDependeDe] = useState<DependeDe>(paso?.depende_de ?? 'profe')
  const [bloqueante, setBloqueante] = useState(paso?.bloqueante ?? false)
  const [dias, setDias] = useState(paso?.dias_esperados?.toString() ?? '')
  const [tiemposVisibles, setTiemposVisibles] = useState(paso?.tiempos_visibles ?? false)
  const [contenidoId, setContenidoId] = useState(paso?.contenido_id?.toString() ?? '')
  const [hitoId, setHitoId] = useState(paso?.hito_id?.toString() ?? '')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setError(null)
    setGuardando(true)
    try {
      await onGuardar({
        nombre: nombre.trim(),
        tipo,
        depende_de: dependeDe,
        bloqueante,
        dias_esperados: dias ? Number(dias) : null,
        tiempos_visibles: tiemposVisibles,
        contenido_id: contenidoId ? Number(contenidoId) : null,
        hito_id: hitoId ? Number(hitoId) : null,
      })
    } catch (e) {
      setError(mensajeError(e, 'No se ha podido guardar el paso.'))
    } finally {
      setGuardando(false) // si se pregunta a quién llega, el formulario sigue abierto detrás
    }
  }

  return (
    <form className="formulario" onSubmit={guardar}>
      <label>
        Nombre del paso
        <input
          required
          autoFocus
          placeholder="Sube tu CV"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
        />
      </label>

      <div className="campos-en-linea">
        <label>
          Qué hace la clienta
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoPaso)}>
            {(Object.entries(NOMBRE_TIPO_PASO) as [TipoPaso, string][]).map(([valor, texto]) => (
              <option key={valor} value={valor}>
                {texto}
              </option>
            ))}
          </select>
        </label>
        <label>
          De quién depende
          <select value={dependeDe} onChange={(e) => setDependeDe(e.target.value as DependeDe)}>
            {(Object.entries(NOMBRE_DEPENDE_DE) as [DependeDe, string][]).map(([valor, texto]) => (
              <option key={valor} value={valor}>
                {texto}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label>
        Contenido (opcional)
        <select value={contenidoId} onChange={(e) => setContenidoId(e.target.value)}>
          <option value="">Sin contenido</option>
          {contenidos.map((contenido) => (
            <option key={contenido.id} value={contenido.id}>
              {contenido.titulo}
            </option>
          ))}
        </select>
      </label>

      <div className="campos-en-linea">
        <label>
          Hito (opcional)
          <select value={hitoId} onChange={(e) => setHitoId(e.target.value)}>
            <option value="">Sin hito</option>
            {hitos.map((hito) => (
              <option key={hito.id} value={hito.id}>
                {hito.nombre}
                {hito.pais ? ` (${hito.pais})` : ''}
              </option>
            ))}
          </select>
          <small>Para comparar a la clienta con lo normal.</small>
        </label>
        <label>
          Días esperados (opcional)
          <input
            type="number"
            min={1}
            max={3650}
            value={dias}
            onChange={(e) => setDias(e.target.value)}
          />
        </label>
      </div>

      <label className="casilla">
        <input
          type="checkbox"
          checked={bloqueante}
          onChange={(e) => setBloqueante(e.target.checked)}
        />
        Imprescindible: no se puede seguir hasta hacerlo
      </label>
      <label className="casilla">
        <input
          type="checkbox"
          checked={tiemposVisibles}
          onChange={(e) => setTiemposVisibles(e.target.checked)}
        />
        La profe ve los tiempos de este paso, si va bien y si se retrasa
      </label>

      {error && (
        <p className="alerta" role="alert">
          {error}
        </p>
      )}

      <div className="botones">
        <button
          type="button"
          className="boton-secundario"
          disabled={guardando}
          onClick={onCancelar}
        >
          Cancelar
        </button>
        <button type="submit" className="boton" disabled={guardando}>
          {guardando ? 'Guardando…' : paso ? 'Guardar el paso' : 'Añadir el paso'}
        </button>
      </div>
    </form>
  )
}

export default PasoFormulario
