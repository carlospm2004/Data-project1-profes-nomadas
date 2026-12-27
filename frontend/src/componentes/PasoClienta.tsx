import { useRef, useState } from 'react'
import { cambiarTarea, type PasoEnCurso, type Tarea } from '../api/clientas.ts'
import { type DependeDe } from '../api/fases.ts'
import { ErrorApi, mensajeError } from '../api/peticiones.ts'
import { contarDias, fecha, siNoEsHoy } from '../formato.ts'
import Confirmar from './Confirmar.tsx'
import Etiqueta from './Etiqueta.tsx'
import Icono from './Icono.tsx'
import { Aviso } from './Mensajes.tsx'
import PedirFecha from './PedirFecha.tsx'

const QUIEN: Record<DependeDe, string> = {
  profe: 'La profe',
  equipo: 'El equipo',
  externo: 'Un tercero',
}

type Accion = 'marcar' | 'omitir' | 'corregir' | 'deshacer'

const TEXTO: Record<Accion, string> = {
  marcar: 'Marcar como hecho',
  omitir: 'Omitir',
  corregir: 'Corregir la fecha',
  deshacer: 'Deshacer',
}

type Props = {
  tarea: Tarea
  enCurso?: PasoEnCurso // sus plazos, si es el paso actual
  inicioRecorrido: string | null
  editable: boolean
  hechas: Set<number> // los pasos hechos del recorrido
  recargar: (guardado: boolean) => Promise<void>
}

/** Un paso del recorrido en el panel: cómo está y lo que se puede hacer con él. */
function PasoClienta({ tarea, enCurso, inicioRecorrido, editable, hechas, recargar }: Props) {
  const [accion, setAccion] = useState<Accion | null>(null)
  const [error, setError] = useState('')
  const [posteriores, setPosteriores] = useState<{ id: number; nombre: string }[]>([])
  const cambiadaPorOtra = useRef(false)

  function cerrar() {
    setAccion(null)
    // Se pide al cerrar y no antes: si la fase se pliega, se llevaría la ventana con el error
    if (cambiadaPorOtra.current) void recargar(false)
    cambiadaPorOtra.current = false
  }

  async function cambiar(estado: 'hecha' | 'omitida' | 'pendiente', dia?: string) {
    try {
      const { posteriores_afectadas } = await cambiarTarea(tarea.id, estado, dia)
      setPosteriores(posteriores_afectadas)
    } catch (e) {
      // Puede que otra persona lo haya cambiado
      cambiadaPorOtra.current = e instanceof ErrorApi && e.estado === 409
      throw e
    }
    // La ventana espera al recorrido nuevo, para no actuar sobre el de antes
    await recargar(true)
    cerrar()
  }

  /** Lo mismo desde una ventana sin fecha: si falla, se dice junto al paso. */
  async function confirmar(estado: 'omitida' | 'pendiente', queFallo: string) {
    try {
      await cambiar(estado)
    } catch (e) {
      setError(mensajeError(e, queFallo))
    }
  }

  const boton = (cual: Accion, clase = 'enlace') => (
    <button
      type="button"
      className={clase}
      aria-label={`${TEXTO[cual]}: ${tarea.nombre}`}
      onClick={() => {
        setError('')
        setPosteriores([])
        setAccion(cual)
      }}
    >
      {clase !== 'enlace' && <Icono nombre="hecho" />} {TEXTO[cual]}
    </button>
  )

  const siguenHechos = tarea.estado === 'hecha' ? [] : posteriores.filter((t) => hechas.has(t.id))
  const actual = tarea.estado === 'en_curso'
  const sinTerminar = actual || tarea.estado === 'pendiente'
  // Los de subir se completan al aceptar el documento
  const sePuedeMarcar = sinTerminar && !tarea.bloqueada_por && tarea.tipo !== 'subir'

  return (
    <div className="paso-clienta">
      <div className="lista-texto">
        {tarea.estado === 'omitida' ? <s>{tarea.nombre}</s> : <strong>{tarea.nombre}</strong>}
        <p className="nota">{situacion(tarea, enCurso)}</p>
        {editable && tarea.bloqueada_por && (
          <p className="nota paso-bloqueado">
            <Icono nombre="candado" />
            <span>
              Antes hay que completar «{tarea.bloqueada_por.nombre}», de la fase «
              {tarea.bloqueada_por.fase}»
            </span>
          </p>
        )}
        {editable && sinTerminar && !tarea.bloqueada_por && tarea.tipo === 'subir' && (
          <p className="nota">Se completa al aceptar su documento</p>
        )}
      </div>

      {!!enCurso?.dias_retraso && (
        <Etiqueta color="amarilla">{contarDias(enCurso.dias_retraso)} de retraso</Etiqueta>
      )}
      {editable && (
        <div className="acciones">
          {sinTerminar && boton('omitir')}
          {sePuedeMarcar && boton('marcar', actual ? 'boton' : 'boton-secundario boton-pequeno')}
          {tarea.estado === 'hecha' && boton('corregir')}
          {!sinTerminar && boton('deshacer')}
        </div>
      )}

      {error && (
        <p className="alerta" role="alert">
          {error}
        </p>
      )}
      {siguenHechos.length > 0 && (
        <div role="status">
          <Aviso>
            Este paso es imprescindible, y hay pasos posteriores que siguen hechos:{' '}
            {siguenHechos.map(({ nombre }) => `«${nombre}»`).join(', ')}. Revisa si también hay que
            deshacerlos.
          </Aviso>
        </div>
      )}

      {accion === 'marcar' && (
        <PedirFecha
          titulo={`¿Marcar «${tarea.nombre}» como hecho?`}
          accion={TEXTO.marcar}
          queFallo="No se ha podido marcar."
          desde={tarea.fecha_inicio ?? inicioRecorrido ?? undefined}
          enviar={(dia) => cambiar('hecha', siNoEsHoy(dia))}
          cerrar={cerrar}
        >
          {!actual && <p>Todavía no le toca: tiene pasos anteriores sin completar.</p>}
        </PedirFecha>
      )}
      {accion === 'corregir' && (
        <PedirFecha
          titulo={`Corregir la fecha de «${tarea.nombre}»`}
          accion="Guardar la fecha"
          queFallo="No se ha podido corregir la fecha."
          dia={tarea.fecha_fin ?? undefined}
          desde={tarea.fecha_inicio ?? undefined}
          enviar={(dia) => cambiar('hecha', dia)}
          cerrar={cerrar}
        />
      )}
      {accion === 'omitir' &&
        (actual ? (
          <PedirFecha
            titulo={`¿Omitir «${tarea.nombre}»?`}
            accion={TEXTO.omitir}
            queFallo="No se ha podido omitir."
            desde={tarea.fecha_inicio ?? undefined}
            enviar={(dia) => cambiar('omitida', siNoEsHoy(dia))}
            cerrar={cerrar}
          >
            <p>No tendrá que hacerlo y no contará en su avance. El siguiente paso empieza ese día.</p>
          </PedirFecha>
        ) : (
          <Confirmar
            titulo={`¿Omitir «${tarea.nombre}»?`}
            accion={TEXTO.omitir}
            confirmar={() => confirmar('omitida', 'No se ha podido omitir.')}
            cerrar={cerrar}
          >
            No tendrá que hacerlo y no contará en su avance.
          </Confirmar>
        ))}
      {accion === 'deshacer' && (
        <Confirmar
          titulo={`¿Deshacer «${tarea.nombre}»?`}
          accion={TEXTO.deshacer}
          confirmar={() => confirmar('pendiente', 'No se ha podido deshacer.')}
          cerrar={cerrar}
        >
          {tarea.estado === 'hecha'
            ? 'Volverá a estar sin hacer y se borrará la fecha en que se completó. Si solo está mal la fecha, corrígela.'
            : 'Volverá a su recorrido y contará en su avance.'}
          {tarea.estado === 'hecha' && tarea.tipo === 'subir' && (
            <strong> Para completarlo otra vez habrá que aceptar un documento.</strong>
          )}
        </Confirmar>
      )}
    </div>
  )
}

/** "Hecho · 06/12/2026 – 11/12/2026", "Un tercero · 60 días de 30 previstos · Desde el 21/12/2026"… */
function situacion(tarea: Tarea, enCurso?: PasoEnCurso): string {
  const { estado, fecha_inicio, fecha_fin, dias_en_curso: dias } = tarea
  // Una omitida puede conservar sus fechas, por si se deshace
  if (estado === 'omitida') return 'Omitido'
  if (estado === 'pendiente') return `Pendiente · ${QUIEN[tarea.depende_de]}`
  const partes = [estado === 'hecha' ? 'Hecho' : `En curso · ${QUIEN[tarea.depende_de]}`]
  if (dias !== null) {
    const previstos = enCurso?.dias_esperados
    partes.push(contarDias(dias) + (previstos ? ` de ${previstos} previstos` : ''))
  }
  if (fecha_inicio && fecha_fin) partes.push(`${fecha(fecha_inicio)} – ${fecha(fecha_fin)}`)
  else if (fecha_inicio) partes.push(`Desde el ${fecha(fecha_inicio)}`)
  else if (fecha_fin) partes.push(fecha(fecha_fin))
  return partes.join(' · ')
}

export default PasoClienta
