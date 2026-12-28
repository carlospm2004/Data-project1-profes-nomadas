import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { mensajeError } from '../api/peticiones.ts'
import { agruparPorFase, editarPregunta, listarPreguntas, type Pregunta } from '../api/preguntas.ts'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Filtros from '../componentes/Filtros.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import { coincide, contarFiltradas, contiene, type Opcion, useFiltros } from '../filtros.ts'
import './Preguntas.css'

const GENERALES = 'generales'
const SIN_FILTROS = { buscar: '', donde: '', estado: '' }

const dondeAparece = (p: Pregunta) => (p.paso_id === null ? GENERALES : String(p.paso_id))

/** Los pasos que tienen alguna pregunta, por fase. */
function pasosConPreguntas(preguntas: Pregunta[]): [string, Opcion[]][] {
  // La primera de cada paso basta.
  const primeras = preguntas.filter((p) => p.paso_id !== null && p.orden === 1)
  return agruparPorFase(primeras).map(([fase, suyas]) => [
    fase,
    suyas.map((p): Opcion => [dondeAparece(p), p.paso ?? '']),
  ])
}

/** Listado de preguntas frecuentes, con filtros y un botón para ocultar cada una. */
function Preguntas() {
  const [preguntas, setPreguntas] = useState<Pregunta[] | null>(null)
  const [error, setError] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const { filtros, cambiar, limpiar } = useFiltros('preguntas', SIN_FILTROS)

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

  const vistas =
    preguntas?.filter(
      (p) =>
        contiene(`${p.pregunta} ${p.respuesta}`, filtros.buscar) &&
        coincide(dondeAparece(p), filtros.donde) &&
        coincide(p.activa ? 'visibles' : 'ocultas', filtros.estado),
    ) ?? []
  const pasos = pasosConPreguntas(preguntas ?? [])
  // Si se borra la última pregunta del paso elegido, aquí ya no se sabe cómo se llamaba.
  const sinPreguntas =
    filtros.donde !== '' &&
    filtros.donde !== GENERALES &&
    !pasos.some(([, suyos]) => suyos.some(([id]) => id === filtros.donde))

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

      {preguntas && preguntas.length > 0 && (
        <>
          <Filtros
            filtros={filtros}
            cambiar={cambiar}
            limpiar={limpiar}
            buscar="Pregunta o respuesta"
            desplegables={[
              {
                campo: 'donde',
                nombre: 'Dónde aparece',
                opciones: [
                  [GENERALES, 'Generales'],
                  ...(sinPreguntas ? [[filtros.donde, 'Paso sin preguntas'] as Opcion] : []),
                ],
                grupos: pasos,
              },
              {
                campo: 'estado',
                nombre: 'Estado',
                opciones: [
                  ['visibles', 'Visibles'],
                  ['ocultas', 'Ocultas'],
                ],
              },
            ]}
          >
            {contarFiltradas(vistas.length, preguntas.length, 'pregunta', 'preguntas')}
          </Filtros>
          {aviso && (
            <p className="alerta" role="alert">
              {aviso}
            </p>
          )}
          {vistas.length === 0 ? (
            <SinDatos>
              Ninguna pregunta coincide con estos filtros. Prueba a cambiarlos o límpialos.
            </SinDatos>
          ) : (
            <ul className="tarjeta lista-preguntas" aria-label="Preguntas frecuentes">
              {vistas.map((pregunta) => (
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
