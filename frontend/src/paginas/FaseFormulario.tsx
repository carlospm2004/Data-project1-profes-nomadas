import { type FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { type Contenido, listarContenidos } from '../api/contenidos.ts'
import {
  borrarPaso,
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
  type Paso,
  type TipoPaso,
  verFase,
} from '../api/fases.ts'
import { contarClientas, listarPaises, type Pais } from '../api/paises.ts'
import { mensajeCarga, mensajeError } from '../api/peticiones.ts'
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
  // Se ha guardado un cambio en los pasos, pero los que se ven son los de antes.
  const [desactualizada, setDesactualizada] = useState(false)
  const sinTocar = editando !== null || desactualizada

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

  async function guardarPaso(datos: DatosPaso) {
    if (editando === 'nuevo') await crearPaso(Number(id), datos)
    else if (editando !== null) await editarPaso(editando, datos)
    setEditando(null)
    await recargar()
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

  async function quitarPaso(pasoId: number) {
    setAviso(null)
    try {
      await borrarPaso(pasoId)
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
              <button type="button" className="boton" onClick={() => setEditando('nuevo')}>
                <Icono nombre="mas" /> Añadir paso
              </button>
            )}
          </div>

          {aviso && (
            <p className="alerta" role="alert">
              {aviso}
            </p>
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
                    {paso.orden}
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
                      onClick={() => setEditando(paso.id)}
                    >
                      <Icono nombre="editar" /> Editar
                    </button>
                    <button
                      type="button"
                      className="boton-secundario boton-pequeno"
                      // Si lo tienen clientas, la API no deja borrarlo: se avisa antes.
                      disabled={paso.tareas > 0 || sinTocar}
                      title={
                        paso.tareas > 0
                          ? `Lo tienen ${contarClientas(paso.tareas)} en su recorrido; no se puede quitar.`
                          : undefined
                      }
                      onClick={() => setParaQuitar(paso)}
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
          confirmar={() => quitarPaso(paraQuitar.id)}
          cerrar={() => setParaQuitar(null)}
        >
          Se borrará «{paraQuitar.nombre}» de esta fase. No se puede deshacer.
        </Confirmar>
      )}
    </div>
  )
}

export default FaseFormulario
