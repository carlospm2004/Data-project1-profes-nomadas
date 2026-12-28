import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { mensajeError } from '../api/peticiones.ts'
import {
  agruparPorFase,
  editarPregunta,
  type Filtros,
  filtrarPreguntas,
  listarPreguntas,
  type Pregunta,
  SIN_FILTROS,
} from '../api/preguntas.ts'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import './Preguntas.css'

/** Listado de preguntas frecuentes, con filtros y un botón para ocultar cada una. */
function Preguntas() {
  const [preguntas, setPreguntas] = useState<Pregunta[] | null>(null)
  const [error, setError] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS)

  useEffect(() => {
    listarPreguntas()
      .then(setPreguntas)
      .catch(() => setError(true))
  }, [])

  async function cambiarVisible(pregunta: Pregunta) {
    setAviso(null)
    try {
      const nueva = await editarPregunta(pregunta.id, { activa: !pregunta.activa })
      setPreguntas((actuales) => actuales?.map((p) => (p.id === nueva.id ? nueva : p)) ?? null)
    } catch (e) {
      setAviso(mensajeError(e, 'No se ha podido cambiar.'))
    }
  }

  const filtradas = preguntas && filtrarPreguntas(preguntas, filtros)

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Preguntas frecuentes</h1>
          <p>Decide qué respuestas verán las profes y en qué paso aparecerán.</p>
        </div>
        <Link className="boton" to="/preguntas/nueva">
          <Icono nombre="mas" /> Añadir pregunta
        </Link>
      </header>

      {error && (
        <MensajeError>
          No se han podido cargar las preguntas. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {!error && !preguntas && <Cargando>Cargando preguntas…</Cargando>}
      {preguntas?.length === 0 && (
        <SinDatos>Todavía no hay preguntas frecuentes. Añade la primera.</SinDatos>
      )}

      {preguntas && filtradas && preguntas.length > 0 && (
        <>
          <FiltrosPreguntas
            preguntas={preguntas}
            total={filtradas.length}
            filtros={filtros}
            cambiar={setFiltros}
          />
          {aviso && (
            <p className="alerta" role="alert">
              {aviso}
            </p>
          )}
          {filtradas.length === 0 ? (
            <SinDatos>Ninguna pregunta coincide con los filtros.</SinDatos>
          ) : (
            <ul className="tarjeta lista-preguntas" aria-label="Preguntas frecuentes">
              {filtradas.map((pregunta) => (
                <FilaPregunta
                  key={pregunta.id}
                  pregunta={pregunta}
                  cambiarVisible={() => cambiarVisible(pregunta)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

type PropsFiltros = {
  preguntas: Pregunta[]
  total: number // cuántas quedan con los filtros
  filtros: Filtros
  cambiar: (filtros: Filtros) => void
}

function FiltrosPreguntas({ preguntas, total, filtros, cambiar }: PropsFiltros) {
  // Solo se puede filtrar por los pasos que tienen alguna pregunta. La primera de cada paso basta.
  const conPaso = preguntas.filter((p) => p.paso_id !== null && p.orden === 1)

  return (
    <div className="tarjeta filtros-preguntas">
      <div className="campos-filtro">
        <label className="campo">
          Buscar
          <input
            type="search"
            placeholder="Pregunta o respuesta"
            value={filtros.texto}
            onChange={(e) => cambiar({ ...filtros, texto: e.target.value })}
          />
        </label>
        <label className="campo">
          Dónde aparece
          <select
            value={filtros.donde}
            onChange={(e) => cambiar({ ...filtros, donde: e.target.value })}
          >
            <option value="">Todos</option>
            <option value="generales">Generales</option>
            {agruparPorFase(conPaso).map(([fase, pasos]) => (
              <optgroup key={fase} label={fase}>
                {pasos.map((p) => (
                  <option key={p.id} value={p.paso_id!}>
                    {p.paso}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="campo">
          Estado
          <select
            value={filtros.estado}
            onChange={(e) => cambiar({ ...filtros, estado: e.target.value as Filtros['estado'] })}
          >
            <option value="">Todos</option>
            <option value="visibles">Visibles</option>
            <option value="ocultas">Ocultas</option>
          </select>
        </label>
      </div>
      <div className="pie-filtros">
        <p className="nota" role="status">
          {total === 1 ? '1 pregunta' : `${total} preguntas`}
        </p>
        <button type="button" className="enlace" onClick={() => cambiar(SIN_FILTROS)}>
          <Icono nombre="deshacer" /> Limpiar filtros
        </button>
      </div>
    </div>
  )
}

type PropsFila = { pregunta: Pregunta; cambiarVisible: () => void }

function FilaPregunta({ pregunta, cambiarVisible }: PropsFila) {
  const accion = pregunta.activa ? 'Ocultar' : 'Mostrar'
  return (
    <li>
      <div>
        <h2>{pregunta.pregunta}</h2>
        <p className="respuesta">{pregunta.respuesta}</p>
        <div className="datos-pregunta">
          <Etiqueta color={pregunta.paso ? 'lila' : 'azul'}>{pregunta.paso ?? 'General'}</Etiqueta>
          <span className={`semaforo ${pregunta.activa ? 'bien' : 'sin-datos'}`}>
            {pregunta.activa ? 'Visible' : 'Oculta'}
          </span>
          {pregunta.paso_retirado && (
            <span className="nota">Paso quitado: solo lo ven las clientas que lo conservan</span>
          )}
        </div>
      </div>
      <div className="acciones">
        <Link
          className="boton-secundario boton-pequeno"
          to={`/preguntas/${pregunta.id}`}
          aria-label={`Editar «${pregunta.pregunta}»`}
        >
          <Icono nombre="editar" /> Editar
        </Link>
        <button
          type="button"
          className="boton-secundario boton-pequeno"
          aria-label={`${accion} «${pregunta.pregunta}»`}
          onClick={cambiarVisible}
        >
          <Icono nombre={pregunta.activa ? 'ocultar' : 'ojo'} /> {accion}
        </button>
      </div>
    </li>
  )
}

export default Preguntas
