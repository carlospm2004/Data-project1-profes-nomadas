import { useEffect, useState } from 'react'
import { type Tarea } from '../../api/clientas.ts'
import { type Documento, ultimaEntrega, urlDocumento } from '../../api/documentos.ts'
import Etiqueta from '../../componentes/Etiqueta.tsx'
import { Aviso, Cargando, MensajeError } from '../../componentes/Mensajes.tsx'
import VerFichero from '../../componentes/VerFichero.tsx'
import { diaDe } from '../../formato.ts'
import { usePortal } from '../../zonas/usePortal.ts'
import './Entregas.css'
import { EN_REVISION, QUIEN } from './quien.ts'
import SubirDocumento from './SubirDocumento.tsx'
import TiempoPaso from './TiempoPaso.tsx'

type Papel = {
  tarea: Tarea // de tipo «subir» y sin omitir
  fase?: string // si hace falta decir de cuál es
}

type Props = { papeles: Papel[]; cerrado: boolean }

/** Una tarjeta por documento: cómo va y, si se puede, el botón de subirlo. */
function Entregas({ papeles, cerrado }: Props) {
  const { recargar } = usePortal()
  const [ultimas, setUltimas] = useState<Record<number, Documento | null> | null>(null)
  const [error, setError] = useState(false)
  const ids = papeles.map(({ tarea }) => tarea.id).join()

  useEffect(() => {
    let vigente = true
    Promise.all(ids.split(',').map(async (id) => [id, await ultimaEntrega(Number(id))]))
      .then((entregas) => vigente && setUltimas(Object.fromEntries(entregas)))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [ids])

  function cambiar(tareaId: number, ultima: Documento | null) {
    setUltimas((antes) => ({ ...antes, [tareaId]: ultima }))
    void recargar() // para que las demás pantallas también lo sepan
  }

  if (error) {
    return (
      <MensajeError>
        No hemos podido cargar tus documentos. Vuelve a intentarlo recargando la página.
      </MensajeError>
    )
  }
  if (!ultimas) return <Cargando>Cargando tus documentos…</Cargando>
  return papeles.map((papel) => (
    <TarjetaPapel
      key={papel.tarea.id}
      {...papel}
      cerrado={cerrado}
      ultima={ultimas[papel.tarea.id] ?? null}
      cambiar={(ultima) => cambiar(papel.tarea.id, ultima)}
    />
  ))
}

type PropsTarjeta = Papel & {
  cerrado: boolean
  ultima: Documento | null
  cambiar: (ultima: Documento | null) => void
}

function TarjetaPapel({ tarea, fase, cerrado, ultima, cambiar }: PropsTarjeta) {
  const Titulo = fase ? 'h3' : 'h2' // con la fase, va debajo del título de la página
  const rechazada = ultima?.estado === 'rechazado'
  // Lo último que ha entregado manda sobre el paso, que puede ser de antes de revisarlo
  const falta = rechazada || (!ultima && tarea.estado !== 'hecha')
  const adelantada = tarea.estado === 'pendiente' && !rechazada

  return (
    <section className="tarjeta papel">
      <div className="titulo-tarjeta">
        <div>
          {fase && <p className="nota">{fase}</p>}
          <Titulo>{tarea.nombre}</Titulo>
        </div>
        {ultima?.estado === 'pendiente' && !cerrado && (
          <Etiqueta color="amarilla">{EN_REVISION}</Etiqueta>
        )}
        {ultima?.estado === 'aceptado' && <Etiqueta color="verde">Aceptado</Etiqueta>}
        {!ultima && tarea.estado === 'hecha' && <Etiqueta color="verde">Hecho</Etiqueta>}
        {falta &&
          !cerrado &&
          (adelantada || tarea.bloqueada_por ? (
            <Etiqueta>Más adelante</Etiqueta>
          ) : (
            <Etiqueta color="azul">{QUIEN[tarea.depende_de]}</Etiqueta>
          ))}
      </div>

      {/* Con lo último que ha entregado: el recorrido puede ser de antes de enviarlo */}
      {falta && !cerrado && <TiempoPaso tarea={{ ...tarea, documento: ultima?.estado ?? null }} />}
      {rechazada && !cerrado && (
        <Aviso icono="editar">
          <strong className="corregir">Hay que corregirlo</strong>
          <p>{ultima.comentario_revision || 'Escríbenos y te contamos qué falta.'}</p>
        </Aviso>
      )}
      {ultima && (
        <div className="nota">
          Enviado el {diaDe(ultima.subido_en)}:{' '}
          <VerFichero
            className="enlace fichero-enviado"
            url={urlDocumento(ultima.id)}
            titulo={ultima.nombre_original}
            siFalta="Escríbenos y lo miramos."
          >
            {ultima.nombre_original}
          </VerFichero>
        </div>
      )}

      {cerrado && (falta || ultima?.estado === 'pendiente') && (
        <p className="nota">Tu recorrido ya está cerrado.</p>
      )}
      {!cerrado && falta && tarea.bloqueada_por && (
        <p className="nota">
          Antes hay que completar «{tarea.bloqueada_por.nombre}», de la fase «
          {tarea.bloqueada_por.fase}».
        </p>
      )}
      {/* Siempre puesto, para que el error no desaparezca al cambiar la última entrega */}
      <SubirDocumento
        tarea={tarea}
        ultima={ultima}
        sePuede={falta && !cerrado && !tarea.bloqueada_por}
        texto={rechazada ? 'Subir el corregido' : adelantada ? 'Subir ya' : 'Subir documento'}
        principal={!adelantada}
        cambiar={cambiar}
      />
    </section>
  )
}

export default Entregas
