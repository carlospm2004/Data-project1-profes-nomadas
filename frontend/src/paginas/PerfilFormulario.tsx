import { type FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { contarPasos } from '../api/contenidos.ts'
import { type FaseResumen, listarFases } from '../api/fases.ts'
import { listarPaises, type Pais } from '../api/paises.ts'
import {
  crearPerfil,
  editarPerfil,
  listarProgramas,
  type Perfil,
  type Programa,
  verPerfil,
} from '../api/perfiles.ts'

type Elegida = { fase: FaseResumen; orden: number }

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
      .catch((e) => setError(e instanceof Error ? e.message : 'No se ha podido cargar.'))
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
      if (esNuevo) await crearPerfil(datos)
      else await editarPerfil(Number(id), { ...datos, activo })
      navegar('/perfiles')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar.')
    } finally {
      setGuardando(false)
    }
  }

  const volver = (
    <Link className="volver" to="/perfiles">
      ← Perfiles
    </Link>
  )

  if (!cargado) {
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

  // Las fases ordenadas como las verá la clienta (las paralelas, juntas).
  const enOrden = [...elegidas].sort((a, b) => a.orden - b.orden || a.fase.nombre.localeCompare(b.fase.nombre))

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          {volver}
          <h1>{esNuevo ? 'Añadir perfil' : perfil?.nombre}</h1>
          <p>Elige para quién es el recorrido y qué fases sigue, en orden.</p>
        </div>
      </header>

      {perfil && perfil.clientas_activas > 0 && (
        <div className="aviso">
          <strong>Lo tienen {perfil.clientas_activas} clienta(s) ahora</strong>
          <p>Si cambias sus fases, les cambia el recorrido a partir de ahora.</p>
        </div>
      )}

      <form className="formulario" onSubmit={guardar}>
        <div className="dos-columnas">
          <section className="tarjeta formulario">
            <h2>Datos del perfil</h2>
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
                    {programa.nombre}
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
          </section>

          <section className="tarjeta formulario">
            <h2>Fases</h2>
            <p className="subtitulo-tarjeta">
              Dos fases con el mismo número van a la vez. Solo salen las comunes y las del país de destino.
            </p>

            {quitadas.length > 0 && (
              <p className="aviso" role="status">
                Se han quitado por ser de otro país: {quitadas.join(', ')}.
              </p>
            )}

            {enOrden.length === 0 ? (
              <p className="estado">Todavía no tiene fases.</p>
            ) : (
              <ol className="pasos">
                {enOrden.map(({ fase, orden }) => (
                  <li key={fase.id} className="paso">
                    <input
                      className="orden-fase"
                      type="number"
                      min={1}
                      max={100}
                      required
                      aria-label={`Orden de "${fase.nombre}"`}
                      value={orden}
                      onChange={(e) => cambiarOrden(fase.id, Number(e.target.value))}
                    />
                    <div className="paso-texto">
                      <strong>{fase.nombre}</strong>
                      <div className="paso-etiquetas">
                        <span className={fase.pais ? 'etiqueta azul' : 'etiqueta gris'}>
                          {fase.pais ?? 'Común'}
                        </span>
                        <span className="etiqueta gris">{contarPasos(fase.total_pasos)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="boton-enlace"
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
                className="boton-secundario boton-pequeno"
                disabled={!paraAnadir}
                onClick={anadirFase}
              >
                Añadir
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
          <button type="submit" className="boton" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          <Link className="boton-secundario" to="/perfiles">
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  )
}

export default PerfilFormulario
