import { useEffect, useState } from 'react'
import { nombreCompleto } from '../api/clientas.ts'
import { type DocumentoPorRevisar, documentosPorRevisar } from '../api/documentos.ts'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import Tabla from '../componentes/Tabla.tsx'
import { contar, conMayuscula, diaDe, haceCuanto } from '../formato.ts'
import './Documentos.css'

/** Entregas pendientes de revisión, en el orden de antigüedad que devuelve la API. */
function Documentos() {
  const [documentos, setDocumentos] = useState<DocumentoPorRevisar[] | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vigente = true
    documentosPorRevisar()
      .then((datos) => vigente && setDocumentos(datos))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [intento])

  function reintentar() {
    setError(false)
    setIntento((anterior) => anterior + 1)
  }

  return (
    <div className="pagina pagina-documentos">
      <header className="cabecera-pagina">
        <div>
          <h1>Documentos</h1>
          <p>Revisa primero las entregas que llevan más tiempo esperando.</p>
        </div>
        {documentos && (
          <Etiqueta color="amarilla">
            {contar(documentos.length, 'pendiente de revisar', 'pendientes de revisar')}
          </Etiqueta>
        )}
      </header>

      {error && (
        <MensajeError>
          <p>No se han podido cargar los documentos. Vuelve a intentarlo.</p>
          <button type="button" className="boton-secundario" onClick={reintentar}>
            Reintentar documentos
          </button>
        </MensajeError>
      )}
      {!error && !documentos && <Cargando>Cargando documentos…</Cargando>}
      {documentos?.length === 0 && (
        <SinDatos>No hay documentos pendientes de revisión. ¡Estáis al día!</SinDatos>
      )}
      {documentos && documentos.length > 0 && (
        <Tabla
          nombre="Documentos pendientes de revisión"
          columnas={['Documento', 'Clienta', 'Entregado', 'Estado']}
        >
          {documentos.map((d) => (
            <tr key={d.id}>
              <td className="principal">
                <div className="con-icono documento-pendiente">
                  <span className="disco azul">
                    <Icono nombre="papeles" />
                  </span>
                  <div className="documento-datos">
                    <strong>{d.tarea_nombre}</strong>
                    {d.fase_nombre && <p className="nota">{d.fase_nombre}</p>}
                    <p className="nota">{d.nombre_original}</p>
                  </div>
                </div>
              </td>
              <td>
                {nombreCompleto({ nombre: d.cliente_nombre, apellidos: d.cliente_apellidos })}
                <p className="nota">
                  {conMayuscula(d.programa)} · {d.pais_destino}
                </p>
              </td>
              <td>
                <time dateTime={d.subido_en}>{haceCuanto(d.subido_en)}</time>
                <p className="nota">{diaDe(d.subido_en)}</p>
              </td>
              <td>
                <Etiqueta color="amarilla">Pendiente de revisar</Etiqueta>
              </td>
            </tr>
          ))}
        </Tabla>
      )}
    </div>
  )
}

export default Documentos
