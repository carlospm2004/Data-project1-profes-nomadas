import { type ReactNode, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { completarTarea, type Material, type Recorrido, type Tarea } from '../../api/clientas.ts'
import { detalle, ErrorApi, NOMBRE_TIPO, urlFichero } from '../../api/contenidos.ts'
import Confirmar from '../../componentes/Confirmar.tsx'
import Etiqueta from '../../componentes/Etiqueta.tsx'
import Icono from '../../componentes/Icono.tsx'
import IconoTipo from '../../componentes/IconoTipo.tsx'
import { Aviso, SinDatos } from '../../componentes/Mensajes.tsx'
import VerFichero from '../../componentes/VerFichero.tsx'
import { usePortal } from '../../zonas/usePortal.ts'
import './DetallePaso.css'
import { QUIEN } from './quien.ts'

/** Un paso del recorrido: qué hay que hacer, su material y sus preguntas frecuentes. */
function DetallePaso() {
  const id = Number(useParams().id)
  const { recorrido } = usePortal()
  const tarea = recorrido.fases.flatMap((fase) => fase.tareas).find((t) => t.id === id)

  // Se llega desde el medio de una lista larga
  useEffect(() => {
    document.documentElement.scrollTop = 0
  }, [id])

  return (
    <>
      <Link className="enlace volver-portal" to="/profe/proceso">
        <Icono nombre="volver" /> Volver a mi proceso
      </Link>
      {tarea ? (
        <>
          <QueHacer key={tarea.id} tarea={tarea} recorrido={recorrido} />
          {tarea.material && <MaterialPaso material={tarea.material} />}
          {tarea.preguntas.length > 0 && <Preguntas preguntas={tarea.preguntas} />}
        </>
      ) : (
        <SinDatos>Este paso no está en tu recorrido.</SinDatos>
      )}
    </>
  )
}

function QueHacer({ tarea, recorrido }: { tarea: Tarea; recorrido: Recorrido }) {
  const { recargar, desactualizado } = usePortal()
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState('')

  async function marcar() {
    setError('')
    try {
      await completarTarea(tarea.id)
    } catch (e) {
      // Un 409 explica por qué no se puede; lo demás no le dice nada a la profe.
      setError(
        e instanceof ErrorApi && e.estado === 409
          ? e.message
          : 'No hemos podido marcarlo. Vuelve a intentarlo en un momento.',
      )
      return
    }
    await recargar()
  }

  return (
    <section className="tarjeta que-hacer">
      <div className="titulo-tarjeta">
        <h2>{tarea.nombre}</h2>
        {tarea.estado === 'hecha' ? (
          <Etiqueta color="verde">Hecho</Etiqueta>
        ) : (
          tarea.estado !== 'omitida' && <Etiqueta color="azul">{QUIEN[tarea.depende_de]}</Etiqueta>
        )}
      </div>
      <Situacion tarea={tarea} cerrado={recorrido.fecha_fin !== null}>
        {/* Con el recorrido de antes, podría estar ya marcado */}
        {desactualizado ? (
          <p className="nota">Actualiza tu recorrido para seguir marcando pasos.</p>
        ) : (
          <button type="button" className="boton" onClick={() => setConfirmando(true)}>
            <Icono nombre="marcar" /> Marcar como hecho
          </button>
        )}
      </Situacion>
      {error && (
        <p className="alerta" role="alert">
          {error}
        </p>
      )}
      {confirmando && (
        <Confirmar
          titulo="¿Ya lo has hecho?"
          accion="Marcar como hecho"
          confirmar={marcar}
          cerrar={() => setConfirmando(false)}
        >
          {/* Pendiente: aún no le toca, pero se puede adelantar si nada la bloquea */}
          {tarea.estado === 'pendiente' && (
            <strong>
              Todavía tienes pasos anteriores sin completar. ¿Seguro que ya has hecho este?{' '}
            </strong>
          )}
          Vamos a marcar «{tarea.nombre}» como hecho con la fecha de hoy. Si fue otro día o te
          equivocas, escríbenos y lo cambiamos.
        </Confirmar>
      )}
    </section>
  )
}

type PropsSituacion = {
  tarea: Tarea
  cerrado: boolean
  children: ReactNode // el botón, si la profe puede marcar el paso
}

/** El botón de marcar o, si no puede, por qué. */
function Situacion({ tarea, cerrado, children }: PropsSituacion) {
  if (tarea.estado === 'hecha') return <p className="nota">Este paso ya está completado.</p>
  if (tarea.estado === 'omitida') return <p className="nota">No tienes que hacer este paso.</p>
  if (cerrado) return <p className="nota">Tu recorrido ya está cerrado.</p>
  if (tarea.bloqueada_por) {
    return (
      <Aviso>
        <strong>Todavía no se puede hacer</strong>
        <p>
          Antes hay que completar «{tarea.bloqueada_por.nombre}», de la fase «
          {tarea.bloqueada_por.fase}».
        </p>
      </Aviso>
    )
  }
  if (tarea.depende_de === 'equipo') {
    return <p className="nota">Lo marcaremos nosotras cuando esté hecho.</p>
  }
  // La subida llega con la pantalla de papeles (#51)
  if (tarea.tipo === 'subir') {
    return <p className="nota">Pronto podrás subir aquí tu documento.</p>
  }
  return children
}

function MaterialPaso({ material }: { material: Material }) {
  const datos = [NOMBRE_TIPO[material.tipo], detalle(material)].filter(Boolean).join(' · ')
  const fila = (
    <>
      <IconoTipo tipo={material.tipo} />
      <span className="lista-texto">
        <strong>{material.titulo}</strong>
        <span className="nota">{datos}</span>
      </span>
      <Icono nombre="siguiente" />
    </>
  )
  return (
    <section className="tarjeta">
      <h2>Material</h2>
      {material.url_externa ? (
        <a className="material" href={material.url_externa} target="_blank" rel="noreferrer">
          {fila}
        </a>
      ) : (
        <VerFichero
          className="material"
          url={urlFichero(material.id)}
          titulo={material.titulo}
          siFalta="Escríbenos y te lo hacemos llegar."
        >
          {fila}
        </VerFichero>
      )}
    </section>
  )
}

function Preguntas({ preguntas }: { preguntas: Tarea['preguntas'] }) {
  return (
    <section className="tarjeta preguntas">
      <h2 className="visualmente-oculto">Preguntas frecuentes</h2>
      {preguntas.map(({ id, pregunta, respuesta }) => (
        <details key={id} open={preguntas.length === 1}>
          <summary>
            <h3>{pregunta}</h3>
            <Icono nombre="abajo" />
          </summary>
          <p>{respuesta}</p>
        </details>
      ))}
    </section>
  )
}

export default DetallePaso
