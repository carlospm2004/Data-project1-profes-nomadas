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
import Confirmar from '../componentes/Confirmar.tsx'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Icono from '../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import Tabla from '../componentes/Tabla.tsx'
import { conMayuscula } from '../formato.ts'

/** Listado de perfiles: los recorridos completos que se asignan a las clientas. */
function Perfiles() {
  const [perfiles, setPerfiles] = useState<PerfilResumen[] | null>(null)
  const [error, setError] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [paraBorrar, setParaBorrar] = useState<PerfilResumen | null>(null)

  useEffect(() => {
    listarPerfiles()
      .then(setPerfiles)
      .catch(() => setError(true))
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
    setAviso(null)
    try {
      await borrarPerfil(perfil.id)
      setPerfiles((actuales) => actuales?.filter((p) => p.id !== perfil.id) ?? null)
    } catch (e) {
      // Por ejemplo, un 409 porque lo han tenido clientas: hay que desactivarlo.
      setAviso(e instanceof Error ? e.message : 'No se ha podido borrar.')
    }
  }

  const desactivados = perfiles?.filter((p) => !p.activo).length ?? 0

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Perfiles</h1>
          <p>Cada perfil reúne las fases de un programa y un destino.</p>
        </div>
        <Link className="boton" to="/perfiles/nuevo">
          <Icono nombre="mas" /> Añadir perfil
        </Link>
      </header>

      {aviso && (
        <p className="alerta" role="alert">
          {aviso}
        </p>
      )}
      {error && (
        <MensajeError>
          No se han podido cargar los perfiles. Comprueba que el backend y la base de datos están
          encendidos.
        </MensajeError>
      )}
      {!error && !perfiles && <Cargando>Cargando perfiles…</Cargando>}
      {perfiles?.length === 0 && <SinDatos>Todavía no hay perfiles. Añade el primero.</SinDatos>}

      {perfiles && perfiles.length > 0 && (
        <>
          <p className="nota">
            {perfiles.length === 1 ? '1 perfil' : `${perfiles.length} perfiles`}
            {desactivados > 0 &&
              ` · ${desactivados} ${desactivados === 1 ? 'desactivado' : 'desactivados'}`}
          </p>
          <Tabla
            nombre="Listado de perfiles"
            columnas={['Perfil', 'Fases', 'Clientas ahora', 'Estado', 'Acciones']}
          >
            {perfiles.map((perfil) => (
              <tr key={perfil.id} className={perfil.activo ? undefined : 'apagada'}>
                <td className="principal">
                  <div className="con-icono">
                    <span className="disco azul">
                      <Icono nombre="perfiles" />
                    </span>
                    <div>
                      <strong>{perfil.nombre}</strong>
                      <p className="nota">
                        {perfil.descripcion ??
                          `${conMayuscula(perfil.programa)} · ${perfil.origen} → ${perfil.destino}`}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="sin-cortes">{contarFases(perfil.total_fases)}</td>
                <td className="sin-cortes">{contarClientas(perfil.clientas_activas)}</td>
                <td>
                  <Etiqueta color={perfil.activo ? 'verde' : 'crema'}>
                    {perfil.activo ? 'Activo' : 'Desactivado'}
                  </Etiqueta>
                </td>
                <td>
                  <div className="acciones a-la-izquierda">
                    <Link className="enlace" to={`/perfiles/${perfil.id}`}>
                      Ver perfil <Icono nombre="ir" />
                    </Link>
                    <button
                      type="button"
                      className="boton-secundario boton-pequeno"
                      onClick={() => cambiarActivo(perfil)}
                    >
                      {perfil.activo ? 'Desactivar' : 'Activar'}
                    </button>
                    {perfil.clientas_activas === 0 && (
                      <button
                        type="button"
                        className="boton-secundario boton-pequeno"
                        onClick={() => setParaBorrar(perfil)}
                      >
                        Borrar
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </Tabla>
          <Aviso>
            <strong>¿Qué pasa al desactivar un perfil?</strong> Dejará de estar disponible para
            nuevas asignaciones.
          </Aviso>
        </>
      )}

      {paraBorrar && (
        <Confirmar
          titulo="¿Borrar el perfil?"
          accion="Borrar el perfil"
          confirmar={() => borrar(paraBorrar)}
          cerrar={() => setParaBorrar(null)}
        >
          Se borrará «{paraBorrar.nombre}». Sus fases se conservan. No se puede deshacer.
        </Confirmar>
      )}
    </div>
  )
}

export default Perfiles
