import { type FormEvent, type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import {
  crearClienta,
  type DatosFicha,
  editarFicha,
  type Ficha,
  NIVELES_INGLES,
  type PersonaEquipo,
} from '../api/fichas.ts'
import { type Pais } from '../api/paises.ts'
import { type Programa } from '../api/perfiles.ts'
import { mensajeError } from '../api/peticiones.ts'
import { conMayuscula, hoy } from '../formato.ts'
import Icono from './Icono.tsx'
import { Aviso } from './Mensajes.tsx'

export type Catalogos = { programas: Programa[]; paises: Pais[]; equipo: PersonaEquipo[] }

type Props = {
  ficha?: Ficha // vacía en un alta
  catalogos: Catalogos
  guardada: (ficha: Ficha) => void
}

const CAMPOS = [
  'nombre',
  'apellidos',
  'email',
  'telefono',
  'programa_id',
  'pais_origen_id',
  'pais_destino_id',
  'responsable_id',
  'nivel_ingles',
  'titulacion',
  'objetivo',
  'fecha_alta',
  'fecha_prevista_salida',
] as const satisfies readonly (keyof DatosFicha)[]

type Campo = (typeof CAMPOS)[number]
type Valores = Record<Campo, string>

// Con estos se elige el perfil, así que no cambian mientras tenga uno
const DEL_PERFIL: readonly Campo[] = ['programa_id', 'pais_origen_id', 'pais_destino_id']

const leerValores = (ficha?: Ficha) =>
  Object.fromEntries(
    CAMPOS.map((campo) => [
      campo,
      ficha ? String(ficha[campo] ?? '') : campo === 'fecha_alta' ? hoy() : '',
    ]),
  ) as Valores

/** Lo que ha cambiado, con la forma que espera la API: los números como tales y null si está vacío. */
function leerCambios(valores: Valores, antes: Valores, fijos: readonly Campo[]) {
  const cambios = CAMPOS.filter((c) => valores[c] !== antes[c] && !fijos.includes(c)).map((c) => [
    c,
    valores[c] === '' ? null : c.endsWith('_id') ? Number(valores[c]) : valores[c],
  ])
  return Object.fromEntries(cambios) as Partial<DatosFicha>
}

/** Los datos personales de una clienta y los de su proceso. */
function FormularioFicha({ ficha, catalogos, guardada }: Props) {
  // Solo lo que se ha tocado: el resto sale de la ficha, que puede llegar cambiada por otra persona
  const [editados, setEditados] = useState<Partial<Valores>>({})
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [guardado, setGuardado] = useState(false)

  // Una colocada tampoco: si vuelve a activa, recupera su recorrido
  const fijos = ficha && (ficha.perfil || ficha.estado === 'colocada') ? DEL_PERFIL : []
  const guardados = leerValores(ficha)
  const valores = { ...guardados, ...editados }
  const equipo = catalogos.equipo.map(({ id, nombre }) => ({ id, nombre }))
  if (ficha?.responsable_id && !equipo.some((p) => p.id === ficha.responsable_id)) {
    // Ya no está en el equipo, pero sigue siendo su responsable hasta que se cambie
    equipo.push({ id: ficha.responsable_id, nombre: ficha.responsable ?? 'Sin nombre' })
  }

  const campo = (nombre: Campo) => ({
    value: fijos.includes(nombre) ? guardados[nombre] : valores[nombre],
    disabled: fijos.includes(nombre),
    onChange: (e: { target: { value: string } }) => {
      setGuardado(false)
      setEditados((antes) => ({ ...antes, [nombre]: e.target.value }))
    },
  })

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    if (guardando) return
    setError('')
    setGuardado(false)
    setGuardando(true)
    // En un alta se compara con el formulario vacío: la fecha de hoy no se envía y la pone la API
    const cambios = leerCambios(valores, guardados, fijos)
    try {
      const nueva = ficha ? await editarFicha(ficha.id, cambios) : await crearClienta(cambios)
      // Lo escrito mientras se guardaba sigue pendiente
      setEditados((ahora) =>
        Object.fromEntries(
          CAMPOS.filter((c) => ahora[c] !== editados[c]).map((c) => [c, ahora[c]]),
        ),
      )
      setGuardado(true)
      guardada(nueva)
    } catch (e) {
      setError(mensajeError(e, 'No se ha podido guardar.'))
    } finally {
      setGuardando(false)
    }
  }

  const paises = catalogos.paises.map(({ id, nombre }) => (
    <option key={id} value={id}>
      {nombre}
    </option>
  ))

  return (
    <form className="tarjeta formulario" onSubmit={guardar}>
      <h2>Datos personales</h2>
      <div className="campos-en-linea">
        <label>
          Nombre
          <input required {...CON_TEXTO} {...campo('nombre')} />
        </label>
        <label>
          Apellidos
          <input required {...CON_TEXTO} {...campo('apellidos')} />
        </label>
      </div>
      <div className="campos-en-linea">
        <label>
          Correo
          <input
            type="email"
            required
            pattern="[^@\s]+@[^@\s]+\.[^@\s]+"
            title="Un correo completo, como nombre@ejemplo.com"
            {...campo('email')}
          />
        </label>
        <label>
          Teléfono (opcional)
          <input type="tel" {...campo('telefono')} />
        </label>
      </div>

      <hr className="ficha-separador" />
      <h2>Su proceso</h2>
      <Elegir texto="Programa" {...campo('programa_id')}>
        {catalogos.programas.map(({ id, nombre }) => (
          <option key={id} value={id}>
            {conMayuscula(nombre)}
          </option>
        ))}
      </Elegir>
      <div className="campos-en-linea">
        <Elegir texto="País de origen" {...campo('pais_origen_id')}>
          {paises}
        </Elegir>
        <Elegir texto="País de destino" {...campo('pais_destino_id')}>
          {paises}
        </Elegir>
      </div>
      {fijos.length > 0 && (
        <p className="nota con-candado">
          <Icono nombre="candado" />
          {ficha?.perfil
            ? 'El programa y los países no se pueden cambiar mientras tenga un perfil asignado.'
            : 'El programa y los países no se pueden cambiar mientras esté colocada.'}
        </p>
      )}
      <div className="campos-en-linea">
        <label>
          Nivel de inglés
          <select {...campo('nivel_ingles')}>
            <option value="">Sin indicar</option>
            {NIVELES_INGLES.map((nivel) => (
              <option key={nivel}>{nivel}</option>
            ))}
          </select>
        </label>
        <label>
          Responsable
          <select {...campo('responsable_id')}>
            <option value="">Sin responsable</option>
            {equipo.map(({ id, nombre }) => (
              <option key={id} value={id}>
                {nombre}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Titulación (opcional)
        <input {...campo('titulacion')} />
      </label>
      <label>
        Qué busca (opcional)
        <textarea rows={2} {...campo('objetivo')} />
      </label>
      <div className="campos-en-linea">
        <label>
          Fecha de alta
          <input type="date" required min={ANIO_MINIMO} max={hoy()} {...campo('fecha_alta')} />
        </label>
        <label>
          Salida prevista (opcional)
          <input type="date" min={ANIO_MINIMO} {...campo('fecha_prevista_salida')} />
        </label>
      </div>

      {error && (
        <p className="alerta" role="alert">
          {error}
        </p>
      )}

      {ficha && guardado && Object.keys(editados).length === 0 && (
        <div role="status">
          <Aviso>Cambios guardados.</Aviso>
        </div>
      )}

      <div className="botones">
        <Link className="boton-secundario" to="/clientas">
          Cancelar
        </Link>
        <button type="submit" className="boton" disabled={guardando}>
          <Icono nombre="hecho" />{' '}
          {guardando ? 'Guardando…' : ficha ? 'Guardar cambios' : 'Crear clienta'}
        </button>
      </div>
    </form>
  )
}

// Para que no se cuele un año a medio escribir, como 0026
const ANIO_MINIMO = '2000-01-01'

// La API no admite un nombre solo con espacios
const CON_TEXTO = { pattern: '.*\\S.*', title: 'No puede estar vacío' }

type PropsElegir = {
  texto: string
  value: string
  disabled: boolean
  onChange: (e: { target: { value: string } }) => void
  children: ReactNode
}

/** Un desplegable obligatorio. Si no se puede cambiar, lleva un candado. */
function Elegir({ texto, children, ...campo }: PropsElegir) {
  return (
    <label>
      {texto}
      <select required className={campo.disabled ? 'bloqueado' : undefined} {...campo}>
        <option value="">Selecciona una opción</option>
        {children}
      </select>
    </label>
  )
}

export default FormularioFicha
