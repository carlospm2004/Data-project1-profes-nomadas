import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { avance, type Recorrido, type Tarea, verRecorrido } from '../api/clientas.ts'
import { ErrorApi } from '../api/peticiones.ts'
import BarraProgreso from '../componentes/BarraProgreso.tsx'
import Etiqueta from '../componentes/Etiqueta.tsx'
import FasesRecorrido from '../componentes/FasesRecorrido.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import { conMayuscula, contarDias, fecha } from '../formato.ts'
import './RecorridoClienta.css'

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
          ? 'No se encontró la clienta.' : 'No se ha podido cargar el recorrido. Vuelve a intentarlo recargando la página.')
      })
    return () => { vigente = false }
  }, [id])

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <Link className="enlace volver" to="/clientas">
            <Icono nombre="volver" /> Volver a clientas
          </Link>
          <h1>{[datos?.nombre, datos?.apellidos].filter(Boolean).join(' ') || 'Recorrido'}</h1>
          {datos && (
            <p className="datos-pagina">
              <Etiqueta color="lila">{conMayuscula(datos.programa)}</Etiqueta>
              {[
                `${datos.origen} → ${datos.destino}`,
                datos.fecha_inicio && `Empezó el ${fecha(datos.fecha_inicio)}`,
                datos.fecha_fin && `Cerrado el ${fecha(datos.fecha_fin)}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        {datos && (
          <Link className="boton-secundario" to={`/clientas/${id}`}>
            <Icono nombre="perfiles" /> Ver ficha
          </Link>
        )}
      </header>
      {error && <MensajeError>{error}</MensajeError>}
      {!datos && !error && <Cargando>Cargando recorrido…</Cargando>}
      {datos?.fases.length === 0 && (
        <SinDatos>
          {datos.perfil ? 'Este recorrido no tiene tareas.' : 'Esta clienta todavía no tiene recorrido.'}
        </SinDatos>
      )}
      {datos && datos.fases.length > 0 && <Fases datos={datos} />}
    </div>
  )
}

function Fases({ datos }: { datos: Recorrido }) {
  const { hechas, total, faseActual, partes } = avance(datos)
  const enCurso = datos.fases.flatMap((f) => f.tareas).filter((t) => t.estado === 'en_curso')

  return (
    <>
      <section className="tarjeta avance">
        <div className="titulo-tarjeta">
          <h2>Avance del recorrido</h2>
          <Etiqueta color={faseActual ? 'azul' : 'verde'}>
            {faseActual ? `Fase ${faseActual.posicion} de ${datos.fases.length}` : 'Terminado'}
          </Etiqueta>
        </div>
        <p>
          <strong>
            {hechas} de {total}
          </strong>{' '}
          pasos hechos
        </p>
        <BarraProgreso partes={partes} />
        {enCurso.length > 0 && (
          <p className="nota">
            {enCurso.length === 1 ? 'Paso actual' : 'Pasos actuales'} ·{' '}
            {enCurso.map((t) => t.nombre).join(', ')}
          </p>
        )}
      </section>

      <FasesRecorrido fases={datos.fases}>
        {(tarea) => (
          <div>
            {tarea.estado === 'omitida' ? <s>{tarea.nombre}</s> : <strong>{tarea.nombre}</strong>}
            <p className="nota">{situacion(tarea)}</p>
          </div>
        )}
      </FasesRecorrido>
    </>
  )
}

/** "Hecha · 06/12/2026 – 11/12/2026", "En curso · 5 días · Desde el 21/12/2026"… */
function situacion({ estado, fecha_inicio, fecha_fin, dias_en_curso }: Tarea): string {
  const nombres = { pendiente: 'Pendiente', en_curso: 'En curso', hecha: 'Hecha', omitida: 'Omitida' }
  // Una omitida puede conservar su inicio, por si se deshace
  if (estado === 'omitida') return nombres.omitida
  const partes = [nombres[estado]]
  if (dias_en_curso !== null) partes.push(contarDias(dias_en_curso))
  if (fecha_inicio && fecha_fin) partes.push(`${fecha(fecha_inicio)} – ${fecha(fecha_fin)}`)
  else if (fecha_inicio) partes.push(`Desde el ${fecha(fecha_inicio)}`)
  else if (fecha_fin) partes.push(fecha(fecha_fin))
  return partes.join(' · ')
}
