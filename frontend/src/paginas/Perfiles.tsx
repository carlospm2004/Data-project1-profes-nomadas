import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { contarClientas } from '../api/paises.ts'
import {
  borrarPerfil,
  contarFases,
  editarPerfil,
  listarPerfiles,
  type PerfilResumen,
} from '../api/perfiles.ts'

/** Listado de perfiles: los recorridos completos que se asignan a las clientas. */
function Perfiles() {
  const [perfiles, setPerfiles] = useState<PerfilResumen[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    listarPerfiles()
      .then(setPerfiles)
      .catch(() =>
        setError(
          'No se han podido cargar los perfiles. Comprueba que el backend y la base de datos están encendidos.',
        ),
      )
  }, [])

  async function cambiarActivo(perfil: PerfilResumen) {
    setAviso(null)
    try {
      const nuevo = await editarPerfil(perfil.id, { activo: !perfil.activo })
      setPerfiles((actuales) => actuales?.map((p) => (p.id === perfil.id ? nuevo : p)) ?? null)
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se ha podido cambiar.')
    }
  }

  async function borrar(perfil: PerfilResumen) {
    if (!window.confirm(`¿Borrar el perfil "${perfil.nombre}"? No se puede deshacer.`)) return
    setAviso(null)
    try {
      await borrarPerfil(perfil.id)
      setPerfiles((actuales) => actuales?.filter((p) => p.id !== perfil.id) ?? null)
    } catch (e) {
      // Por ejemplo, un 409 porque lo han tenido clientas: hay que desactivarlo.
      setAviso(e instanceof Error ? e.message : 'No se ha podido borrar.')
    }
  }

  const activos = perfiles?.filter((p) => p.activo).length ?? 0

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Perfiles</h1>
          <p>Los recorridos completos: las fases que sigue una clienta según su programa y su destino.</p>
        </div>
        <Link className="boton" to="/perfiles/nuevo">
          Añadir perfil <span aria-hidden="true">→</span>
        </Link>
      </header>

      {aviso && (
        <p className="alerta" role="alert">
          {aviso}
        </p>
      )}

      <section className="tarjeta">
        {perfiles && perfiles.length > 0 && (
          <p className="subtitulo-tarjeta recuento">
            {perfiles.length === 1 ? '1 perfil' : `${perfiles.length} perfiles`}
            {activos < perfiles.length && ` · ${perfiles.length - activos} desactivado(s)`}
          </p>
        )}
        {error && (
          <p className="estado error" role="alert">
            {error}
          </p>
        )}
        {!error && !perfiles && <p className="estado">Cargando perfiles…</p>}
        {perfiles && perfiles.length === 0 && (
          <p className="estado">Todavía no hay perfiles. Añade el primero.</p>
        )}
        {perfiles && perfiles.length > 0 && (
          <div className="tabla-envoltorio">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Perfil</th>
                  <th scope="col">Fases</th>
                  <th scope="col">Clientas</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className="visualmente-oculto">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {perfiles.map((perfil) => (
                  <tr key={perfil.id} className={perfil.activo ? undefined : 'apagada'}>
                    <td className="principal">
                      <Link to={`/perfiles/${perfil.id}`}>{perfil.nombre}</Link>
                      <div className="nota">
                        {perfil.programa} · {perfil.origen} → {perfil.destino}
                      </div>
                    </td>
                    <td className="sin-cortes">{contarFases(perfil.total_fases)}</td>
                    <td className="sin-cortes">{contarClientas(perfil.clientas_activas)}</td>
                    <td>
                      {perfil.activo ? (
                        <span className="etiqueta verde">Activo</span>
                      ) : (
                        <span className="etiqueta gris">Desactivado</span>
                      )}
                    </td>
                    <td className="acciones">
                      <Link className="boton-enlace" to={`/perfiles/${perfil.id}`}>
                        Editar
                      </Link>
                      <button type="button" className="boton-enlace" onClick={() => cambiarActivo(perfil)}>
                        {perfil.activo ? 'Desactivar' : 'Activar'}
                      </button>
                      <button
                        type="button"
                        className="boton-enlace"
                        disabled={perfil.clientas_activas > 0}
                        title={
                          perfil.clientas_activas > 0
                            ? 'Lo tienen clientas ahora; desactívalo en lugar de borrarlo.'
                            : undefined
                        }
                        onClick={() => borrar(perfil)}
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

export default Perfiles
