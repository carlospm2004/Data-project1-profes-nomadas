import { type FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { listarClientas } from '../api/clientas.ts'
import { type Contenido, listarContenidos } from '../api/contenidos.ts'
import {
  type ClientaAfectada,
  clientasConElPaso,
  clientasDeLaFase,
  contarPerfiles,
  crearFase,
  crearPaso,
  type DatosPaso,
  editarFase,
  editarPaso,
  type Fase,
  type Hito,
  listarHitos,
  NOMBRE_DEPENDE_DE,
  NOMBRE_TIPO_PASO,
  ordenarPasos,
  quitarPaso,
  type Paso,
  type TipoPaso,
  verFase,
} from '../api/fases.ts'
import { listarPaises, type Pais } from '../api/paises.ts'
import { mensajeCarga, mensajeError } from '../api/peticiones.ts'
import CambiarPaso, { type Cambio, type Pregunta } from '../componentes/CambiarPaso.tsx'
import Confirmar from '../componentes/Confirmar.tsx'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Icono, { type NombreIcono } from '../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError, SinActualizar } from '../componentes/Mensajes.tsx'
import { ICONO_TIPO } from '../componentes/iconosTipo.ts'
import PasoFormulario from '../componentes/PasoFormulario.tsx'
import { olvidarFiltros } from '../filtros.ts'
import { contarDias } from '../formato.ts'

const ICONO_PASO: Record<TipoPaso, NombreIcono> = { ver: 'video', subir: 'subir', marcar: 'marcar' }

/** Alta (/fases/nueva) y edición (/fases/:id) de una fase con sus pasos. */
function FaseFormulario() {
  const { id } = useParams()
  const esNueva = id === undefined
  const navegar = useNavigate()

  const [fase, setFase] = useState<Fase | null>(null)
  const [nombre, setNombre] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [paisId, setPaisId] = useState('')
  const [paises, setPaises] = useState<Pais[]>([])
  const [contenidos, setContenidos] = useState<Contenido[]>([])
  const [hitos, setHitos] = useState<Hito[]>([])
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  // Al abrir una fase se ven sus pasos; los datos se editan con un botón.
  const [editandoDatos, setEditandoDatos] = useState(esNueva)
  const [guardando, setGuardando] = useState(false)
  // Paso que se está editando: su id, 'nuevo' o nada.
  const [editando, setEditando] = useState<number | 'nuevo' | null>(null)
  const [paraQuitar, setParaQuitar] = useState<Paso | null>(null)
  const [comprobando, setComprobando] = useState(false)
  // Un cambio a la espera de elegir a qué clientas les llega.
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const [conservan, setConservan] = useState<string[]>([])
  // Se ha guardado un cambio en los pasos, pero los que se ven son los de antes.
  const [desactualizada, setDesactualizada] = useState(false)
  const sinTocar = editando !== null || desactualizada || comprobando

  useEffect(() => {
    listarPaises()
      .then(setPaises)
      .catch((e) => setError(mensajeCarga(e, 'No se han podido cargar los países.')))
    if (esNueva) return
    Promise.all([verFase(Number(id)), listarContenidos(), listarHitos()])
      .then(([datos, todosLosContenidos, todosLosHitos]) => {
        setFase(datos)
        setNombre(datos.nombre)
        setDescripcion(datos.descripcion ?? '')
        setPaisId(datos.pais_id?.toString() ?? '')
        setContenidos(todosLosContenidos)
        setHitos(todosLosHitos)
      })
      .catch((e) => setError(mensajeCarga(e, 'No se ha podido cargar la fase.')))
  }, [esNueva, id])

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setError(null)
    setGuardando(true)
    const datos = {
      nombre,
      descripcion: descripcion || null,
      pais_id: paisId ? Number(paisId) : null,
    }
    try {
      if (esNueva) {
        // Al crearla se abre su edición para añadirle los pasos.
        const nueva = await crearFase(datos)
        olvidarFiltros('fases')
        setEditandoDatos(false)
        navegar(`/fases/${nueva.id}`, { replace: true })
      } else {
        setFase(await editarFase(Number(id), datos))
        setEditandoDatos(false)
      }
    } catch (e) {
      setError(mensajeError(e, 'No se ha podido guardar.'))
    } finally {
      setGuardando(false)
    }
  }

  /** Recarga la fase después de cambiar sus pasos. Si falla, el cambio ya está guardado. */
  async function recargar() {
    try {
      setFase(await verFase(Number(id)))
      setDesactualizada(false)
    } catch {
      setDesactualizada(true)
    }
  }

  /** Guarda el cambio de un paso, preguntando antes a qué clientas les llega si hay alguna. */
  async function guardarPaso(datos: DatosPaso) {
    if (editando === 'nuevo') {
      const clientas = await clientasDeLaFase(Number(id))
      if (clientas.length > 0) {
        return preguntar({ accion: 'anadir', faseId: Number(id), datos }, clientas)
      }
      await crearPaso(Number(id), datos)
    } else {
      const paso = fase?.pasos.find((p) => p.id === editando)
      if (!paso) return
      const cambios = loQueCambia(paso, datos)
      if (Object.keys(cambios).length === 0) return setEditando(null)
      const clientas = noSePuede(paso, cambios) ? [] : await clientasConElPaso(paso.id)
      if (clientas.length > 0) {
        return preguntar({ accion: 'editar', paso, datos: cambios }, clientas)
      }
      await editarPaso(paso.id, cambios)
    }
    await pasoGuardado()
  }

  async function preguntar(cambio: Cambio, clientas: ClientaAfectada[]) {
    // Su programa y por dónde van ayudan a elegir, pero sin ellos también se puede.
    const listado = await listarClientas().catch(() => [])
    setPregunta({ cambio, clientas, listado })
  }

  async function pasoGuardado(loConservan: string[] = []) {
    setPregunta(null)
    setEditando(null)
    setConservan(loConservan)
    await recargar()
  }

  function editar(cual: number | 'nuevo') {
    setConservan([])
    setEditando(cual)
  }

  async function mover(posicion: number, desplazamiento: -1 | 1) {
    if (!fase) return
    const ids = fase.pasos.map((paso) => paso.id)
    const destino = posicion + desplazamiento
    ;[ids[posicion], ids[destino]] = [ids[destino], ids[posicion]]
    setAviso(null)
    try {
      setFase(await ordenarPasos(fase.id, ids))
    } catch (e) {
      setAviso(mensajeError(e, 'No se ha podido cambiar el orden.'))
    }
  }

  const tipoDe = (paso: Paso) =>
    contenidos.find((c) => c.id === paso.contenido_id)?.tipo ?? 'documento'

  function cancelarDatos() {
    if (!fase) return
    setNombre(fase.nombre)
    setDescripcion(fase.descripcion ?? '')
    setPaisId(fase.pais_id?.toString() ?? '')
    setError(null)
    setEditandoDatos(false)
  }

  /** Si alguna clienta lo tiene sin hacer, pregunta a quién se le quita. */
  async function pedirQuitar(paso: Paso) {
    setAviso(null)
    setConservan([])
    setComprobando(true)
    try {
      const clientas = await clientasConElPaso(paso.id)
      if (clientas.length > 0) await preguntar({ accion: 'quitar', paso }, clientas)
      else setParaQuitar(paso)
    } catch (e) {
      setAviso(mensajeError(e, 'No se ha podido comprobar quién tiene el paso.'))
    } finally {
      setComprobando(false)
    }
  }

  async function quitarSinPreguntar(pasoId: number) {
    try {
      await quitarPaso(pasoId)
      await recargar()
    } catch (e) {
      setAviso(mensajeError(e, 'No se ha podido quitar el paso.'))
    }
  }

  const volver = (
    <Link className="enlace volver" to="/fases">
      <Icono nombre="volver" /> Volver a fases
    </Link>
  )

  if (!esNueva && !fase) {
    return (
      <div className="pagina">
        <div>{volver}</div>
        {error ? <MensajeError>{error}</MensajeError> : <Cargando />}
      </div>
    )
  }

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          {volver}
          <h1>{esNueva ? 'Añadir fase' : fase?.nombre}</h1>
          <p>
            {esNueva
              ? 'Ponle nombre y, si es solo para un país, elígelo. Después le añades los pasos.'
              : 'Configura los pasos y el tiempo previsto para cada uno.'}
          </p>
        </div>
        {!editandoDatos && (
          <button type="button" className="boton-secundario" onClick={() => setEditandoDatos(true)}>
            <Icono nombre="editar" /> Editar datos
          </button>
        )}
      </header>

      {fase && fase.total_perfiles > 1 && (
        <Aviso>
          <strong>Esta fase se usa en {contarPerfiles(fase.total_perfiles)}.</strong> Lo que cambies
          aquí cambia en todos.
        </Aviso>
      )}

      {editandoDatos && (
        <form className="tarjeta formulario" onSubmit={guardar}>
          <h2>Datos de la fase</h2>
          <div className="campos-en-linea">
            <label>
              Nombre
              <input required value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </label>
            <label>
              País
              <select value={paisId} onChange={(e) => setPaisId(e.target.value)}>
                <option value="">Común a todos los países</option>
                {paises.map((pais) => (
                  <option key={pais.id} value={pais.id}>
                    {pais.nombre}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Descripción (opcional)
            <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
          </label>

          {error && (
            <p className="alerta" role="alert">
              {error}
            </p>
          )}

          <div className="botones">
            {esNueva ? (
              <Link className="boton-secundario" to="/fases">
                Cancelar
              </Link>
            ) : (
              <button type="button" className="boton-secundario" onClick={cancelarDatos}>
                Cancelar
              </button>
            )}
            <button type="submit" className="boton" disabled={guardando}>
              <Icono nombre="hecho" />{' '}
              {guardando ? 'Guardando…' : esNueva ? 'Crear y añadir pasos' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      )}

      {fase && (
        <section className="tarjeta">
          <div className="titulo-tarjeta">
            <h2>Perfiles que usan esta fase</h2>
            <Etiqueta color="azul">{fase.pais ?? 'Común'}</Etiqueta>
          </div>
          {fase.perfiles.length === 0 ? (
            <p className="nota">Todavía no está en ningún perfil.</p>
          ) : (
            <ul className="perfiles-fase">
              {fase.perfiles.map((perfil) => (
                <li key={perfil.id}>
                  <Icono nombre="perfiles" /> {perfil.nombre}
                  {!perfil.activo && <Etiqueta>Desactivado</Etiqueta>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {fase && (
        <section className="tarjeta">
          <div className="titulo-tarjeta">
            <h2>Pasos</h2>
            {!sinTocar && (
              <button type="button" className="boton" onClick={() => editar('nuevo')}>
                <Icono nombre="mas" /> Añadir paso
              </button>
            )}
          </div>

          {aviso && (
            <p className="alerta" role="alert">
              {aviso}
            </p>
          )}

          {conservan.length > 0 && (
            <div role="status">
              <Aviso>
                <strong>Lo conservan: {conservan.join(', ')}.</strong> Ya habían entregado un documento
                de este paso o lo acaban de empezar.
              </Aviso>
            </div>
          )}

          {desactualizada && (
            <SinActualizar actualizar={recargar}>
              Pero no se han podido actualizar los pasos, y los que ves son los de antes.
            </SinActualizar>
          )}

          {fase.pasos.length === 0 && !desactualizada && editando !== 'nuevo' && (
            <p className="estado">Todavía no tiene pasos. Añade el primero.</p>
          )}

          <ol className="lista">
            {fase.pasos.map((paso, posicion) =>
              editando === paso.id ? (
                <li key={paso.id} className="editando">
                  <PasoFormulario
                    paso={paso}
                    contenidos={contenidos}
                    hitos={hitos}
                    onGuardar={guardarPaso}
                    onCancelar={() => setEditando(null)}
                  />
                </li>
              ) : (
                <li key={paso.id}>
                  <span className="disco pequeno lila" aria-hidden="true">
                    {/* No su orden: los quitados que alguien conserva dejan huecos */}
                    {posicion + 1}
                  </span>
                  <div className="lista-texto">
                    <div className="lista-titulo">
                      <h3>{paso.nombre}</h3>
                      {paso.bloqueante && <Etiqueta color="azul">Imprescindible</Etiqueta>}
                    </div>
                    <p className="nota datos-paso">
                      <Icono nombre={ICONO_PASO[paso.tipo]} />
                      {[
                        NOMBRE_TIPO_PASO[paso.tipo],
                        NOMBRE_DEPENDE_DE[paso.depende_de],
                        paso.dias_esperados && contarDias(paso.dias_esperados),
                        paso.hito && `Hito: ${paso.hito}`,
                        paso.tiempos_visibles && 'La profe ve los tiempos',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {paso.contenido && (
                      <p className="nota datos-paso contenido-paso">
                        <Icono nombre={ICONO_TIPO[tipoDe(paso)]} /> {paso.contenido}
                      </p>
                    )}
                  </div>
                  <div className="acciones">
                    <button
                      type="button"
                      className="boton-secundario boton-pequeno boton-icono"
                      aria-label={`Subir "${paso.nombre}"`}
                      disabled={posicion === 0 || sinTocar}
                      onClick={() => mover(posicion, -1)}
                    >
                      <Icono nombre="arriba" />
                    </button>
                    <button
                      type="button"
                      className="boton-secundario boton-pequeno boton-icono"
                      aria-label={`Bajar "${paso.nombre}"`}
                      disabled={posicion === fase.pasos.length - 1 || sinTocar}
                      onClick={() => mover(posicion, 1)}
                    >
                      <Icono nombre="abajo" />
                    </button>
                    <button
                      type="button"
                      className="boton-secundario boton-pequeno"
                      disabled={sinTocar}
                      onClick={() => editar(paso.id)}
                    >
                      <Icono nombre="editar" /> Editar
                    </button>
                    <button
                      type="button"
                      className="boton-secundario boton-pequeno"
                      disabled={sinTocar}
                      onClick={() => pedirQuitar(paso)}
                    >
                      Quitar
                    </button>
                  </div>
                </li>
              ),
            )}
            {editando === 'nuevo' && (
              <li className="editando">
                <PasoFormulario
                  contenidos={contenidos}
                  hitos={hitos}
                  onGuardar={guardarPaso}
                  onCancelar={() => setEditando(null)}
                />
              </li>
            )}
          </ol>
        </section>
      )}

      {paraQuitar && (
        <Confirmar
          titulo="¿Quitar el paso?"
          accion="Quitar el paso"
          confirmar={() => quitarSinPreguntar(paraQuitar.id)}
          cerrar={() => setParaQuitar(null)}
        >
          Se quitará «{paraQuitar.nombre}» de esta fase. No se puede deshacer.
          {paraQuitar.tareas > 0 && ' Las clientas que ya lo hicieron lo conservan en su recorrido.'}
        </Confirmar>
      )}

      {pregunta && (
        <CambiarPaso {...pregunta} guardado={pasoGuardado} cerrar={() => setPregunta(null)} />
      )}
    </div>
  )
}

/** Con tareas, la API no deja cambiar el tipo desde o hacia subir: no hay nada que elegir. */
const noSePuede = (paso: Paso, { tipo }: Partial<DatosPaso>) =>
  tipo !== undefined && [paso.tipo, tipo].includes('subir') && paso.tareas > 0

/** Solo los datos distintos, para no pisar lo que haya cambiado otra persona. */
function loQueCambia(paso: Paso, datos: DatosPaso): Partial<DatosPaso> {
  const campos = Object.keys(datos) as (keyof DatosPaso)[]
  return Object.fromEntries(
    campos.filter((campo) => datos[campo] !== paso[campo]).map((campo) => [campo, datos[campo]]),
  )
}

export default FaseFormulario
