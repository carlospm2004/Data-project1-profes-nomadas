import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { contarPasos } from '../api/contenidos.ts'
import { borrarFase, contarPerfiles, type FaseResumen, listarFases } from '../api/fases.ts'

/** Listado de fases: los bloques de pasos con los que se montan los perfiles. */
function Fases() {
  const [fases, setFases] = useState<FaseResumen[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    listarFases()
      .then(setFases)
      .catch(() =>
        setError(
          'No se han podido cargar las fases. Comprueba que el backend y la base de datos están encendidos.',
        ),
      )
  }, [])

  async function borrar(fase: FaseResumen) {
    if (!window.confirm(`¿Borrar la fase "${fase.nombre}" y sus pasos? No se puede deshacer.`)) return
    setAviso(null)
    try {
      await borrarFase(fase.id)
      setFases((actuales) => actuales?.filter((f) => f.id !== fase.id) ?? null)
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se ha podido borrar.')
    }
  }

  const sinUsar = fases?.filter((f) => f.total_perfiles === 0).length ?? 0

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Fases</h1>
          <p>Los bloques de pasos con los que se montan los perfiles. Una fase puede ir en varios.</p>
        </div>
        <Link className="boton" to="/fases/nueva">
          Añadir fase <span aria-hidden="true">→</span>
        </Link>
      </header>

      {aviso && (
        <p className="alerta" role="alert">
          {aviso}
        </p>
      )}

      <section className="tarjeta">
        {fases && fases.length > 0 && (
          <p className="subtitulo-tarjeta recuento">
            {fases.length === 1 ? '1 fase' : `${fases.length} fases`}
            {sinUsar > 0 && ` · ${sinUsar} sin usar en ningún perfil`}
          </p>
        )}
        {error && (
          <p className="estado error" role="alert">
            {error}
          </p>
        )}
        {!error && !fases && <p className="estado">Cargando fases…</p>}
        {fases && fases.length === 0 && (
          <p className="estado">Todavía no hay fases. Añade la primera.</p>
        )}
        {fases && fases.length > 0 && (
          <div className="tabla-envoltorio">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Fase</th>
                  <th scope="col">País</th>
                  <th scope="col">Pasos</th>
                  <th scope="col">Se usa en</th>
                  <th scope="col">
                    <span className="visualmente-oculto">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {fases.map((fase) => (
                  <tr key={fase.id}>
                    <td>
                      <Link to={`/fases/${fase.id}`}>{fase.nombre}</Link>
                    </td>
                    <td>
                      {fase.pais ? (
                        <span className="etiqueta azul">{fase.pais}</span>
                      ) : (
                        <span className="etiqueta gris">Común</span>
                      )}
                    </td>
                    <td className="sin-cortes">{contarPasos(fase.total_pasos)}</td>
                    <td className="sin-cortes">
                      {fase.total_perfiles === 0 ? (
                        <span className="etiqueta gris">Sin usar</span>
                      ) : (
                        <span className="etiqueta lila">{contarPerfiles(fase.total_perfiles)}</span>
                      )}
                    </td>
                    <td className="acciones">
                      <Link className="boton-enlace" to={`/fases/${fase.id}`}>
                        Editar
                      </Link>
                      <button
                        type="button"
                        className="boton-enlace"
                        // Si la usa algún perfil, la API no deja borrarla: se avisa antes.
                        disabled={fase.total_perfiles > 0}
                        title={
                          fase.total_perfiles > 0
                            ? `Se usa en ${contarPerfiles(fase.total_perfiles)}; quítala de ellos para poder borrarla.`
                            : undefined
                        }
                        onClick={() => borrar(fase)}
                      >
                        Borrar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default Fases
