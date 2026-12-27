import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { type Clienta, listarClientas } from '../api/clientas.ts'
import AsignarPerfil from '../componentes/AsignarPerfil.tsx'
import Etiqueta, { EtiquetaEstado } from '../componentes/Etiqueta.tsx'
import Icono from '../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import Tabla from '../componentes/Tabla.tsx'
import { conMayuscula } from '../formato.ts'

function Clientas() {
  const [clientas, setClientas] = useState<Clienta[] | null>(null)
  const [error, setError] = useState(false)

  const [seleccion, setSeleccion] = useState<Clienta | null>(null)
  const [aviso, setAviso] = useState('')

  function actualizarPerfil(perfil: string, tareas: number) {
    if (!seleccion) return
    setClientas((lista) => lista?.map((c) => c.id === seleccion.id ? { ...c, perfil } : c) ?? null)
    setSeleccion(null)
    setAviso(`Perfil asignado. ${tareas === 1 ? 'Se creó una tarea.' : `Se crearon ${tareas} tareas.`}`)
  }

  useEffect(() => {
    let vigente = true
    listarClientas()
      .then((datos) => vigente && setClientas(datos))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [])

  const conPerfil = clientas?.filter((c) => c.perfil !== null).length ?? 0

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Clientas</h1>
          <p>Consulta el estado, el destino y el perfil de cada clienta, y abre su ficha o su recorrido.</p>
        </div>
        <Link className="boton" to="/clientas/nueva">
          <Icono nombre="mas" /> Nueva clienta
        </Link>
      </header>

      {error && (
        <MensajeError>
          No se han podido cargar las clientas. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {!error && !clientas && <Cargando>Cargando clientas…</Cargando>}
      {clientas?.length === 0 && <SinDatos>Todavía no hay clientas.</SinDatos>}
      {aviso && (
        <div role="status">
          <Aviso>{aviso}</Aviso>
        </div>
      )}
      {seleccion && (
        <AsignarPerfil clienta={seleccion} cerrar={() => setSeleccion(null)} guardar={actualizarPerfil} />
      )}

      {clientas && clientas.length > 0 && (
        <>
          <p className="nota">
            {clientas.length === 1 ? '1 clienta' : `${clientas.length} clientas`} · {conPerfil} con
            perfil · {clientas.length - conPerfil} sin perfil
          </p>
          <Tabla
            nombre="Listado de clientas"
            columnas={['Clienta', 'Programa', 'Destino', 'Estado', 'Perfil activo', '']}
          >
            {clientas.map((c) => (
              <tr key={c.id}>
                <td className="principal">
                  <strong>{[c.nombre, c.apellidos].filter(Boolean).join(' ') || 'Sin nombre'}</strong>
                </td>
                <td>
                  <Etiqueta color="lila">{conMayuscula(c.programa)}</Etiqueta>
                </td>
                <td>{c.destino}</td>
                <td>
                  <EtiquetaEstado estado={c.estado} />
                </td>
                <td>
                  {c.perfil ?? (c.estado === 'colocada' || c.estado === 'baja' ? '—' : (
                    <button
                      className="boton-secundario boton-pequeno"
                      type="button"
                      onClick={() => {
                        setAviso('')
                        setSeleccion(c)
                      }}
                    >
                      Asignar perfil
                    </button>
                  ))}
                </td>
                <td>
                  <div className="acciones">
                    <Link className="enlace" to={`/clientas/${c.id}`}>
                      Ver ficha
                    </Link>
                    <Link className="enlace" to={`/clientas/${c.id}/recorrido`}>
                      Ver recorrido <Icono nombre="ir" />
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </Tabla>
        </>
      )}
    </div>
  )
}

export default Clientas
