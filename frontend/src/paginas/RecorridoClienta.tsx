import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { avance, type Progreso, type Recorrido, verProgreso, verRecorrido } from '../api/clientas.ts'
import { mensajeCarga } from '../api/peticiones.ts'
import BarraProgreso from '../componentes/BarraProgreso.tsx'
import Etiqueta, { EtiquetaEstado } from '../componentes/Etiqueta.tsx'
import FasesRecorrido from '../componentes/FasesRecorrido.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinActualizar, SinDatos } from '../componentes/Mensajes.tsx'
import PasoClienta from '../componentes/PasoClienta.tsx'
import TarjetaRitmo from '../componentes/TarjetaRitmo.tsx'
import { conMayuscula, fecha } from '../formato.ts'
import './RecorridoClienta.css'

export default function RecorridoClienta() {
  const { id } = useParams()
  return <Detalle key={id} id={Number(id)} />
}

function Detalle({ id }: { id: number }) {
  const [[datos, progreso], setDatos] = useState<[Recorrido, Progreso] | [null, null]>([null, null])
  const [error, setError] = useState('')
  const [desactualizado, setDesactualizado] = useState(false)

  useEffect(() => {
    let vigente = true
    leer(id)
      .then((resultado) => vigente && setDatos(resultado))
      .catch((e) => {
        if (vigente) setError(mensajeCarga(e, 'No se ha podido cargar el recorrido.'))
      })
    return () => { vigente = false }
  }, [id])

  /** Un cambio en un paso mueve los demás, así que se vuelve a pedir todo. */
  async function recargar(guardado: boolean) {
    try {
      setDatos(await leer(id))
      setDesactualizado(false)
    } catch {
      if (guardado) setDesactualizado(true)
    }
  }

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
              <EtiquetaEstado estado={progreso.estado} />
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
      {desactualizado && (
        <SinActualizar actualizar={() => recargar(true)}>
          Pero no hemos podido actualizar el recorrido que ves.
        </SinActualizar>
      )}
      {datos && datos.fases.length > 0 && (
        <Fases
          datos={datos}
          progreso={progreso}
          editable={datos.fecha_fin === null && !desactualizado}
          recargar={recargar}
        />
      )}
    </div>
  )
}

const leer = (id: number) => Promise.all([verRecorrido(id), verProgreso(id)])

type PropsFases = {
  datos: Recorrido
  progreso: Progreso
  editable: boolean
  recargar: (guardado: boolean) => Promise<void>
}

function Fases({ datos, progreso, editable, recargar }: PropsFases) {
  const { hechas, total, faseActual, partes } = avance(datos)
  const tareas = datos.fases.flatMap((f) => f.tareas)
  const enCurso = tareas.filter((t) => t.estado === 'en_curso')
  const idsHechas = new Set(tareas.filter((t) => t.estado === 'hecha').map((t) => t.id))

  return (
    <>
      <div className="rejilla resumen-recorrido">
        {progreso.ritmo && <TarjetaRitmo ritmo={progreso.ritmo} />}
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
      </div>

      <FasesRecorrido fases={datos.fases}>
        {(tarea) => (
          <PasoClienta
            tarea={tarea}
            enCurso={progreso.pasos_en_curso.find((p) => p.tarea_id === tarea.id)}
            inicioRecorrido={datos.fecha_inicio}
            editable={editable}
            hechas={idsHechas}
            recargar={recargar}
          />
        )}
      </FasesRecorrido>
    </>
  )
}
