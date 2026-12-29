import { type FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { type Clienta, listarClientas } from '../api/clientas.ts'
import { contarPasos } from '../api/contenidos.ts'
import { type FaseResumen, listarFases } from '../api/fases.ts'
import { contarClientas, listarPaises, type Pais } from '../api/paises.ts'
import {
  clientasDelCambio,
  crearPerfil,
  type DatosPerfil,
  type DestinatariasDeFase,
  editarPerfil,
  listarProgramas,
  type Perfil,
  type Programa,
  verPerfil,
} from '../api/perfiles.ts'
import { mensajeCarga, mensajeError } from '../api/peticiones.ts'
import CabeceraViaje from '../componentes/CabeceraViaje.tsx'
import CambiarFase, { type CambioDeFase } from '../componentes/CambiarFase.tsx'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Icono from '../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError } from '../componentes/Mensajes.tsx'
import { olvidarFiltros } from '../filtros.ts'
import { conMayuscula } from '../formato.ts'

type Elegida = { fase: FaseResumen; orden: number }

/** El perfil a la espera de elegir a quién le llega cada fase añadida o quitada. */
type Pregunta = {
  datos: DatosPerfil
  cambios: CambioDeFase[]
  elecciones: DestinatariasDeFase[] // las que ya ha elegido, en el mismo orden
  listado: Clienta[]
}

/** Alta (/perfiles/nuevo) y edición (/perfiles/:id) de un perfil con sus fases. */
function PerfilFormulario() {
  const { id } = useParams()
  const esNuevo = id === undefined
  const navegar = useNavigate()

  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [nombre, setNombre] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [programaId, setProgramaId] = useState('')
  const [origenId, setOrigenId] = useState('')
  const [destinoId, setDestinoId] = useState('')
  const [activo, setActivo] = useState(true)
  const [elegidas, setElegidas] = useState<Elegida[]>([])
  const [paraAnadir, setParaAnadir] = useState('')
  const [quitadas, setQuitadas] = useState<string[]>([])

  const [fases, setFases] = useState<FaseResumen[]>([])
  const [paises, setPaises] = useState<Pais[]>([])
  const [programas, setProgramas] = useState<Programa[]>([])
  const [cargado, setCargado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)

  useEffect(() => {
    Promise.all([
      listarFases(),
      listarPaises(),
      listarProgramas(),
      esNuevo ? Promise.resolve(null) : verPerfil(Number(id)),
    ])
      .then(([todasLasFases, todosLosPaises, todosLosProgramas, datos]) => {
        setFases(todasLasFases)
        setPaises(todosLosPaises)
        setProgramas(todosLosProgramas)
        if (datos) {
          setPerfil(datos)
          setNombre(datos.nombre)
          setDescripcion(datos.descripcion ?? '')
          setProgramaId(String(datos.programa_id))
          setOrigenId(String(datos.pais_origen_id))
          setDestinoId(String(datos.pais_destino_id))
          setActivo(datos.activo)
          setElegidas(
            datos.fases.flatMap((f) => {
              const fase = todasLasFases.find((t) => t.id === f.id)
              return fase ? [{ fase, orden: f.orden }] : []
            }),
          )
        }
        setCargado(true)
      })
      .catch((e) => setError(mensajeCarga(e, 'No se ha podido cargar el perfil.')))
  }, [esNuevo, id])

  /** Fases comunes o del país de destino: las únicas que acepta la API. */
  const valeParaDestino = (fase: FaseResumen, destino: string) =>
    fase.pais_id === null || String(fase.pais_id) === destino

  const disponibles = fases.filter(
    (fase) => valeParaDestino(fase, destinoId) && !elegidas.some((e) => e.fase.id === fase.id),
  )

  function cambiarDestino(nuevo: string) {
    // Las fases de otro país ya no valen: se quitan y se avisa.
    const fuera = elegidas.filter((e) => !valeParaDestino(e.fase, nuevo))
    setQuitadas(fuera.map((e) => e.fase.nombre))
    setElegidas(elegidas.filter((e) => valeParaDestino(e.fase, nuevo)))
    setDestinoId(nuevo)
  }

  function anadirFase() {
    const fase = fases.find((f) => String(f.id) === paraAnadir)
    if (!fase) return
    const siguiente = Math.max(0, ...elegidas.map((e) => e.orden)) + 1
    setElegidas([...elegidas, { fase, orden: siguiente }])
    setParaAnadir('')
  }

  function cambiarOrden(faseId: number, orden: number) {
    setElegidas(elegidas.map((e) => (e.fase.id === faseId ? { ...e, orden } : e)))
  }

  /** Las fases añadidas y quitadas que afectan a alguna clienta. */
  async function buscarCambios(actual: Perfil): Promise<CambioDeFase[]> {
    const anadidas = elegidas.map((e) => e.fase).filter((f) => !actual.fases.some((a) => a.id === f.id))
    const quitadas = actual.fases.filter((a) => !elegidas.some((e) => e.fase.id === a.id))
    const buscar = async (accion: CambioDeFase['accion'], fase: { id: number; nombre: string }) => ({
      accion,
      faseId: fase.id,
      nombre: fase.nombre,
      clientas: await clientasDelCambio(actual.id, fase.id),
    })
    const cambios = await Promise.all([
      ...quitadas.map((fase) => buscar('quitar', fase)),
      ...anadidas.map((fase) => buscar('anadir', fase)),
    ])
    return cambios.filter((cambio) => cambio.clientas.length > 0)
  }

  /** Guarda lo elegido para una fase y pasa a la siguiente; con la última, guarda el perfil. */
  async function elegir({ datos, cambios, elecciones, listado }: Pregunta, ids: number[]) {
    const todas = [...elecciones, { fase_id: cambios[elecciones.length].faseId, clientas: ids }]
    if (todas.length < cambios.length) {
      return setPregunta({ datos, cambios, listado, elecciones: todas })
    }
    await editarPerfil(Number(id), { ...datos, activo, clientas_por_fase: todas })
    navegar('/perfiles')
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setError(null)
    setGuardando(true)
    const datos = {
      nombre,
      descripcion: descripcion || null,
      programa_id: Number(programaId),
      pais_origen_id: Number(origenId),
      pais_destino_id: Number(destinoId),
      fases: elegidas.map((e) => ({ fase_id: e.fase.id, orden: e.orden })),
    }
    try {
      if (perfil) {
        // Guardar sustituye todas las fases: se perderían los cambios de otra persona.
        if (!mismasFases(perfil, await verPerfil(perfil.id))) {
          return setError(
            'Otra persona ha cambiado las fases de este perfil. Recarga la página para verlas y vuelve a hacer tus cambios.',
          )
        }
        const cambios = await buscarCambios(perfil)
        if (cambios.length > 0) {
          // Su programa y por dónde van ayudan a elegir, pero sin ellos también se puede.
          const listado = await listarClientas().catch(() => [])
          return setPregunta({ datos, cambios, elecciones: [], listado })
        }
        await editarPerfil(perfil.id, { ...datos, activo })
      } else await crearPerfil(datos)
      if (esNuevo) olvidarFiltros('perfiles')
      navegar('/perfiles')
    } catch (e) {
      setError(mensajeError(e, 'No se ha podido guardar.'))
    } finally {
      setGuardando(false)
    }
  }

  const volver = (
    <Link className="enlace volver" to="/perfiles">
      <Icono nombre="volver" /> Volver a perfiles
    </Link>
  )

  if (!cargado) {
    return (
      <div className="pagina">
        <div>{volver}</div>
        {error ? <MensajeError>{error}</MensajeError> : <Cargando />}
      </div>
    )
  }

  // Las fases ordenadas como las verá la clienta (las paralelas, juntas).
  const enOrden = elegidas
    .map((e) => ({ ...e, paralela: elegidas.some((o) => o !== e && o.orden === e.orden) }))
    .sort((a, b) => a.orden - b.orden || a.fase.nombre.localeCompare(b.fase.nombre))

  const nombreDe = (lista: { id: number; nombre: string }[], elegido: string) =>
    lista.find((e) => String(e.id) === elegido)?.nombre

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          {volver}
          <h1>{esNuevo ? 'Añadir perfil' : perfil?.nombre}</h1>
          <p>Configura los datos del perfil y el orden de las fases.</p>
        </div>
        {perfil && (
          <Etiqueta color={perfil.activo ? 'verde' : 'crema'}>
            {perfil.activo ? 'Activo' : 'Desactivado'}
          </Etiqueta>
        )}
      </header>

      {perfil && perfil.clientas_activas > 0 && (
        <Aviso>
          <strong>Ahora lo tiene{perfil.clientas_activas === 1 ? '' : 'n'} {contarClientas(perfil.clientas_activas)}.</strong>{' '}
          Si añades o quitas una fase, eliges a quién le llega. El orden cambia para todas.
        </Aviso>
      )}

      <form className="formulario" onSubmit={guardar}>
        <div className="rejilla">
          <section className="tarjeta tarjeta-viaje">
            <CabeceraViaje
              programa={nombreDe(programas, programaId)}
              origen={nombreDe(paises, origenId)}
              destino={nombreDe(paises, destinoId)}
            >
              <h2>Datos del perfil</h2>
            </CabeceraViaje>
            <div className="corte" />
            <div className="datos-perfil formulario">
            <label>
              Nombre
              <input
                required
                placeholder="Crèche · España → Irlanda"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
            </label>
            <label>
              Descripción (opcional)
              <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
            </label>
            <label>
              Programa
              <select required value={programaId} onChange={(e) => setProgramaId(e.target.value)}>
                <option value="" disabled>
                  Elige uno
                </option>
                {programas.map((programa) => (
                  <option key={programa.id} value={programa.id}>
                    {conMayuscula(programa.nombre)}
                  </option>
                ))}
              </select>
            </label>
            <div className="campos-en-linea">
              <label>
                País de origen
                <select required value={origenId} onChange={(e) => setOrigenId(e.target.value)}>
                  <option value="" disabled>
                    Elige uno
                  </option>
                  {paises.map((pais) => (
                    <option key={pais.id} value={pais.id}>
                      {pais.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                País de destino
                <select required value={destinoId} onChange={(e) => cambiarDestino(e.target.value)}>
                  <option value="" disabled>
                    Elige uno
                  </option>
                  {paises.map((pais) => (
                    <option key={pais.id} value={pais.id}>
                      {pais.nombre}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!esNuevo && (
              <label className="casilla">
                <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
                Activo: se puede asignar a clientas nuevas
              </label>
            )}
            </div>
          </section>

          <section className="tarjeta formulario">
            <h2>Fases</h2>
            <p className="nota">
              Las fases con el mismo número se hacen en paralelo. Solo puedes añadir las comunes y las
              del país de destino.
            </p>

            {quitadas.length > 0 && (
              <div role="status">
                <Aviso>Se han quitado por ser de otro país: {quitadas.join(', ')}.</Aviso>
              </div>
            )}

            {enOrden.length === 0 ? (
              <p className="estado">Todavía no tiene fases.</p>
            ) : (
              <ol className="lista">
                {enOrden.map(({ fase, orden, paralela }) => (
                  <li key={fase.id}>
                    <input
                      className={paralela ? 'orden-fase paralela' : 'orden-fase'}
                      type="number"
                      min={1}
                      max={100}
                      required
                      aria-label={`Orden de "${fase.nombre}"`}
                      value={orden}
                      onChange={(e) => cambiarOrden(fase.id, Number(e.target.value))}
                    />
                    <div className="lista-texto">
                      <Link className="enlace" to={`/fases/${fase.id}`}>
                        {fase.nombre} <Icono nombre="siguiente" />
                      </Link>
                      <p className="nota">
                        {contarPasos(fase.total_pasos)} · {fase.pais ?? 'Común'}
                      </p>
                    </div>
                    {paralela && <Etiqueta color="azul">En paralelo</Etiqueta>}
                    <button
                      type="button"
                      className="boton-secundario boton-pequeno"
                      aria-label={`Quitar "${fase.nombre}"`}
                      onClick={() => setElegidas(elegidas.filter((e) => e.fase.id !== fase.id))}
                    >
                      Quitar
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <div className="anadir-fase">
              <select
                aria-label="Fase para añadir"
                value={paraAnadir}
                disabled={!destinoId}
                onChange={(e) => setParaAnadir(e.target.value)}
              >
                <option value="">{destinoId ? 'Elige una fase…' : 'Elige antes el destino'}</option>
                {disponibles.map((fase) => (
                  <option key={fase.id} value={fase.id}>
                    {fase.nombre}
                    {fase.pais ? ` (${fase.pais})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="boton-secundario"
                disabled={!paraAnadir}
                onClick={anadirFase}
              >
                <Icono nombre="mas" /> Añadir fase
              </button>
            </div>
          </section>
        </div>

        {error && (
          <p className="alerta" role="alert">
            {error}
          </p>
        )}

        <div className="botones">
          <Link className="boton-secundario" to="/perfiles">
            Cancelar
          </Link>
          <button type="submit" className="boton" disabled={guardando}>
            <Icono nombre="hecho" /> {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>

      {pregunta && (
        <CambiarFase
          key={pregunta.elecciones.length}
          cambio={pregunta.cambios[pregunta.elecciones.length]}
          posicion={
            pregunta.cambios.length > 1
              ? `${pregunta.elecciones.length + 1} de ${pregunta.cambios.length}`
              : ''
          }
          ultima={pregunta.elecciones.length + 1 === pregunta.cambios.length}
          listado={pregunta.listado}
          enviar={(ids) => elegir(pregunta, ids)}
          cerrar={() => setPregunta(null)}
        />
      )}
    </div>
  )
}

const mismasFases = (a: Perfil, b: Perfil) =>
  a.fases.length === b.fases.length &&
  a.fases.every((fase) => b.fases.some((f) => f.id === fase.id && f.orden === fase.orden))

export default PerfilFormulario
