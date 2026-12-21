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
  verFase,
} from '../api/fases.ts'
import { listarPaises, type Pais } from '../api/paises.ts'
import PasoFormulario from '../componentes/PasoFormulario.tsx'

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
  const [guardado, setGuardado] = useState(false)
  const [guardando, setGuardando] = useState(false)
  // Paso que se está editando: su id, 'nuevo' o nada.
  const [editando, setEditando] = useState<number | 'nuevo' | null>(null)

  useEffect(() => {
    listarPaises().then(setPaises).catch(() => setPaises([]))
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
      .catch((e) => setError(e instanceof Error ? e.message : 'No se ha podido cargar.'))
  }, [esNueva, id])

  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    setError(null)
    setGuardado(false)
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
        navegar(`/fases/${nueva.id}`, { replace: true })
      } else {
        setFase(await editarFase(Number(id), datos))
        setGuardado(true)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar.')
    } finally {
      setGuardando(false)
    }
  }

  /** Recarga la fase después de cambiar sus pasos. */
  async function recargar() {
    setFase(await verFase(Number(id)))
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
      setAviso(e instanceof Error ? e.message : 'No se ha podido cambiar el orden.')
    }
  }

  async function quitarPaso(pasoId: number, nombrePaso: string) {
    if (!window.confirm(`¿Borrar el paso "${nombrePaso}"? No se puede deshacer.`)) return
    setAviso(null)
    try {
      await borrarPaso(pasoId)
      await recargar()
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se ha podido borrar el paso.')
    }
  }

  const volver = (
    <Link className="volver" to="/fases">
      ← Fases
    </Link>
  )

  if (!esNueva && !fase) {
    return (
      <div className="pagina">
        <div>{volver}</div>
        {error ? (
          <div className="tarjeta estado error" role="alert">
            {error}
          </div>
        ) : (
          <div className="tarjeta estado">Cargando…</div>
        )}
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
              : 'Cambia sus datos y monta sus pasos en orden.'}
          </p>
        </div>
      </header>

      {fase && fase.total_perfiles > 1 && (
        <div className="aviso">
          <strong>Esta fase se usa en {contarPerfiles(fase.total_perfiles)}</strong>
          <p>Lo que cambies aquí cambia en todos: {fase.perfiles.map((p) => p.nombre).join(', ')}.</p>
        </div>
      )}

      <div className="dos-columnas">
        <form className="tarjeta formulario" onSubmit={guardar}>
          <h2>Datos de la fase</h2>
          <label>
            Nombre
            <input required value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          <label>
            Descripción (opcional)
            <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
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

          {error && (
            <p className="alerta" role="alert">
              {error}
            </p>
          )}
          {guardado && <p className="nota" role="status">Cambios guardados.</p>}

          <div className="botones">
            <button type="submit" className="boton" disabled={guardando}>
              {guardando ? 'Guardando…' : esNueva ? 'Crear y añadir pasos' : 'Guardar'}
            </button>
            <Link className="boton-secundario" to="/fases">
              {esNueva ? 'Cancelar' : 'Volver'}
            </Link>
          </div>
        </form>

        {fase && (
          <section className="tarjeta">
            <h2>Dónde se usa</h2>
            {fase.perfiles.length === 0 ? (
              <p className="subtitulo-tarjeta">Todavía no está en ningún perfil.</p>
            ) : (
              <ul className="lista-simple">
                {fase.perfiles.map((perfil) => (
                  <li key={perfil.id}>
                    {perfil.nombre}
                    {!perfil.activo && <span className="etiqueta gris">Desactivado</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {fase && (
        <section className="tarjeta">
          <div className="titulo-con-accion">
            <h2>Pasos</h2>
            {editando === null && (
              <button type="button" className="boton boton-pequeno" onClick={() => setEditando('nuevo')}>
                Añadir paso
              </button>
            )}
          </div>

          {aviso && (
            <p className="alerta" role="alert">
              {aviso}
            </p>
          )}

          {fase.pasos.length === 0 && editando !== 'nuevo' && (
            <p className="estado">Todavía no tiene pasos. Añade el primero.</p>
          )}

          <ol className="pasos">
            {fase.pasos.map((paso, posicion) =>
              editando === paso.id ? (
                <li key={paso.id} className="paso editando">
                  <PasoFormulario
                    paso={paso}
                    contenidos={contenidos}
                    hitos={hitos}
                    onGuardar={guardarPaso}
                    onCancelar={() => setEditando(null)}
                  />
                </li>
              ) : (
                <li key={paso.id} className="paso">
                  <span className="paso-numero" aria-hidden="true">
                    {paso.orden}
                  </span>
                  <div className="paso-texto">
                    <strong>{paso.nombre}</strong>
                    <div className="paso-etiquetas">
                      <span className="etiqueta">{NOMBRE_TIPO_PASO[paso.tipo]}</span>
                      <span className="etiqueta">{NOMBRE_DEPENDE_DE[paso.depende_de]}</span>
                      {paso.bloqueante && <span className="etiqueta amarilla">Bloqueante</span>}
                      {paso.contenido && <span className="etiqueta lila">{paso.contenido}</span>}
                      {paso.hito && <span className="etiqueta azul">Hito: {paso.hito}</span>}
                      {paso.dias_esperados && (
                        <span className="etiqueta gris">{paso.dias_esperados} d</span>
                      )}
                    </div>
                  </div>
                  <div className="acciones">
                    <button
                      type="button"
                      className="boton-enlace"
                      aria-label={`Subir "${paso.nombre}"`}
                      disabled={posicion === 0 || editando !== null}
                      onClick={() => mover(posicion, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="boton-enlace"
                      aria-label={`Bajar "${paso.nombre}"`}
                      disabled={posicion === fase.pasos.length - 1 || editando !== null}
                      onClick={() => mover(posicion, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="boton-enlace"
                      disabled={editando !== null}
                      onClick={() => setEditando(paso.id)}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="boton-enlace"
                      // Si lo tienen clientas, la API no deja borrarlo: se avisa antes.
                      disabled={paso.tareas > 0 || editando !== null}
                      title={
                        paso.tareas > 0
                          ? `Lo tienen ${paso.tareas} clienta(s) en su recorrido; no se puede borrar.`
                          : undefined
                      }
                      onClick={() => quitarPaso(paso.id, paso.nombre)}
                    >
                      Borrar
                    </button>
                  </div>
                </li>
              ),
            )}
            {editando === 'nuevo' && (
              <li className="paso editando">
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
    </div>
  )
}

export default FaseFormulario
