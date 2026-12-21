import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { type Recorrido, verRecorrido } from '../api/clientas.ts'
import { ErrorApi } from '../api/peticiones.ts'
import './RecorridoClienta.css'

const estados = { pendiente: 'Pendiente', en_curso: 'En curso', hecha: 'Hecha', omitida: 'Omitida' }

function fecha(valor: string | null) {
  return valor ? valor.split('-').reverse().join('/') : '—'
}

export default function RecorridoClienta() {
  const { id } = useParams()
  return <Detalle key={id} id={Number(id)} />
}

function Detalle({ id }: { id: number }) {
  const [datos, setDatos] = useState<Recorrido | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let vigente = true
    verRecorrido(id)
      .then((resultado) => vigente && setDatos(resultado))
      .catch((e) => {
        if (vigente) setError(e instanceof ErrorApi && e.estado === 404
          ? 'No se encontró la clienta.' : 'No se ha podido cargar el recorrido.')
      })
    return () => { vigente = false }
  }, [id])

  const tareas = datos?.fases.flatMap((fase) => fase.tareas) ?? []
  const contar = (estado: keyof typeof estados) => tareas.filter((t) => t.estado === estado).length

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <Link className="volver" to="/clientas">← Volver a clientas</Link>
          <h1>{[datos?.nombre, datos?.apellidos].filter(Boolean).join(' ') || 'Recorrido'}</h1>
          {datos?.perfil && (
            <p>
              {datos.perfil} · Inicio {fecha(datos.fecha_inicio)}
              {datos.fecha_fin ? ` · Cerrado el ${fecha(datos.fecha_fin)}` : ' · Activo'}
            </p>
          )}
        </div>
      </header>
      {error && <div className="tarjeta estado error" role="alert">{error}</div>}
      {!datos && !error && <div className="tarjeta estado" role="status">Cargando recorrido…</div>}
      {datos && !tareas.length && (
        <div className="tarjeta estado">
          {datos.perfil ? 'Este recorrido no tiene tareas.' : 'Esta clienta todavía no tiene recorrido.'}
        </div>
      )}
      {tareas.length > 0 && (
        <section className="resumen" aria-label="Avance del recorrido">
          <div className="dato destacado">
            <span>Tareas hechas</span>
            <strong>{contar('hecha')} de {tareas.length}</strong>
          </div>
          <div className="dato"><span>En curso</span><strong>{contar('en_curso')}</strong></div>
          <div className="dato"><span>Pendientes</span><strong>{contar('pendiente')}</strong></div>
          <div className="dato"><span>Omitidas</span><strong>{contar('omitida')}</strong></div>
        </section>
      )}
      {datos?.fases.map((fase) => (
        <section key={fase.id} className="tarjeta">
          <h2>{fase.nombre}</h2>
          <div className="tabla-envoltorio">
            <table className="tabla" aria-label={fase.nombre}>
              <thead>
                <tr>
                  <th scope="col">Tarea</th><th scope="col">Estado</th>
                  <th scope="col">Inicio</th><th scope="col">Fin</th>
                </tr>
              </thead>
              <tbody>
                {fase.tareas.map((t) => (
                  <tr key={t.id}>
                    <td>{t.estado === 'omitida' ? <s className="omitida">{t.nombre}</s> : t.nombre}</td>
                    <td>
                      <span className={`estado-tarea ${t.estado}`}>
                        {estados[t.estado]}
                        {t.dias_en_curso !== null && ` · ${t.dias_en_curso} d`}
                      </span>
                    </td>
                    <td>{fecha(t.fecha_inicio)}</td>
                    <td>{fecha(t.fecha_fin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  )
}
