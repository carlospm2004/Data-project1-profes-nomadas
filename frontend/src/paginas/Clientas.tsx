import { Link } from 'react-router'
import { useEffect, useState } from 'react'
import { type Clienta, listarClientas } from '../api/clientas.ts'

import AsignarPerfil from '../componentes/AsignarPerfil.tsx'

const estados = {
  activa: { texto: 'Activa', color: 'verde' },
  pausada: { texto: 'En pausa', color: 'amarilla' },
  colocada: { texto: 'Colocada', color: 'lila' },
  baja: { texto: 'Baja', color: 'gris' },
}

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
          <p>Consulta el estado, el destino y el perfil activo de cada clienta.</p>
        </div>
      </header>

      {error && (
        <div className="tarjeta estado error" role="alert">
          No se han podido cargar las clientas. Vuelve a intentarlo recargando la página.
        </div>
      )}
      {!error && !clientas && <div className="tarjeta estado" role="status">Cargando clientas…</div>}
      {clientas?.length === 0 && <div className="tarjeta estado">Todavía no hay clientas.</div>}

      {clientas && clientas.length > 0 && (
        <>
          <section className="resumen" aria-label="Resumen de clientas">
            <div className="dato destacado">
              <span>Total de clientas</span>
              <strong>{clientas.length}</strong>
            </div>
            <div className="dato">
              <span>Con perfil activo</span>
              <strong>{conPerfil}</strong>
            </div>
            <div className="dato">
              <span>Sin perfil activo</span>
              <strong>{clientas.length - conPerfil}</strong>
            </div>
          </section>

          {aviso && <p role="status" className="tarjeta">{aviso}</p>}
          {seleccion && (
            <AsignarPerfil clienta={seleccion} cerrar={() => setSeleccion(null)} guardar={actualizarPerfil} />
          )}
          <div className="tarjeta tabla-envoltorio">
            <table className="tabla" aria-label="Listado de clientas">
              <thead>
                <tr>
                  <th scope="col">Clienta</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Programa</th>
                  <th scope="col">Destino</th>
                  <th scope="col">Perfil activo</th>
                  <th scope="col">Seguimiento</th>
                </tr>
              </thead>
              <tbody>
                {clientas.map((c) => {
                  const estado = estados[c.estado]
                  return (
                    <tr key={c.id}>
                      <td><strong>{[c.nombre, c.apellidos].filter(Boolean).join(' ') || 'Sin nombre'}</strong></td>
                      <td><span className={`etiqueta ${estado.color}`}>{estado.texto}</span></td>
                      <td>{c.programa}</td>
                      <td>{c.destino}</td>
                      <td>
                        {c.perfil ?? (
                          <button className="boton boton-pequeno" type="button"
                            onClick={() => { setAviso(''); setSeleccion(c) }}>
                            Asignar perfil
                          </button>
                        )}
                      </td>
                      <td>
                        <Link to={`/clientas/${c.id}/recorrido`}>Ver recorrido →</Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

export default Clientas
