import { useEffect, useState, type FormEvent } from 'react'
import { asignarPerfil, perfilesDisponibles, type Clienta, type PerfilDisponible } from '../api/clientas.ts'
import { mensajeError } from '../api/peticiones.ts'
import { conMayuscula } from '../formato.ts'
import Ventana from './Ventana.tsx'

type Props = {
  clienta: Omit<Clienta, 'avance'>
  cerrar: () => void
  guardar: (perfil: string, tareas: number) => void
}

export default function AsignarPerfil({ clienta, cerrar, guardar }: Props) {
  const [perfiles, setPerfiles] = useState<PerfilDisponible[] | null>(null)
  const [id, setId] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const elegido = perfiles?.find((p) => p.id === Number(id))

  useEffect(() => {
    let vigente = true
    perfilesDisponibles(clienta.id)
      .then((datos) => vigente && setPerfiles(datos))
      .catch(() => vigente && setError('No se han podido cargar los perfiles. Cierra la ventana y vuelve a intentarlo.'))
    return () => {
      vigente = false
    }
  }, [clienta.id])

  async function confirmar(evento: FormEvent) {
    evento.preventDefault()
    if (!elegido || enviando) return
    setEnviando(true)
    setError('')
    try {
      const resultado = await asignarPerfil(clienta.id, elegido.id)
      guardar(elegido.nombre, resultado.tareas_generadas)
    } catch (e) {
      setError(
        // Puede haberse asignado aunque la respuesta no llegue.
        mensajeError(
          e,
          'No sabemos si se ha asignado.',
          'Comprueba el listado antes de volver a intentarlo.',
        ),
      )
      setEnviando(false)
    }
  }

  return (
    <Ventana titulo="Asignar perfil" cerrar={cerrar} bloqueada={enviando}>
      <form className="formulario" onSubmit={confirmar}>
        <p>{clienta.nombre ?? 'Sin nombre'} {clienta.apellidos} · {conMayuscula(clienta.programa)} · {clienta.destino}</p>
        {!perfiles && !error && <p role="status">Buscando perfiles compatibles…</p>}
        {perfiles?.length === 0 && <p>No hay perfiles activos con pasos para este programa, origen y destino.</p>}
        {perfiles && perfiles.length > 0 && (
          <label>
            Perfil
            <select required value={id} disabled={enviando} onChange={(e) => setId(e.target.value)}>
              <option value="">Selecciona un perfil</option>
              {perfiles.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
            {elegido && <small>{elegido.pasos === 1 ? 'Se creará una tarea pendiente.' : `Se crearán ${elegido.pasos} tareas pendientes.`}</small>}
          </label>
        )}
        {error && <p role="alert" className="alerta">{error}</p>}
        <div className="botones">
          <button type="button" className="boton-secundario" disabled={enviando} onClick={cerrar}>Cancelar</button>
          <button type="submit" className="boton" disabled={!elegido || enviando}>
            {enviando ? 'Asignando…' : 'Confirmar asignación'}
          </button>
        </div>
      </form>
    </Ventana>
  )
}
