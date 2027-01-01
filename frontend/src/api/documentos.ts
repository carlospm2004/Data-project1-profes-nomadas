// Llamadas a la API de documentos (backend/app/documentos.py): lo que entrega la profe.

import { pedir } from './peticiones.ts'

/** Una entrega de un paso. Si se rechaza, la siguiente es otra. */
export type Documento = {
  id: number
  nombre_original: string
  subido_en: string // fecha y hora
  estado: 'pendiente' | 'aceptado' | 'rechazado'
  comentario_revision: string | null
}

/** Uno de la cola de revisión, con de quién es. */
export type DocumentoPorRevisar = Documento & {
  cliente_nombre: string | null
  cliente_apellidos: string | null
  tarea_nombre: string
  fase_nombre: string | null
  programa: string
  pais_destino: string
}

/** Los que el equipo puede revisar, los más antiguos primero. */
export const documentosPorRevisar = () =>
  pedir<DocumentoPorRevisar[]>('/api/documentos?estado=pendiente')

/** La última de una tarea, que es la que cuenta. Vacía si no ha entregado nada. */
export async function ultimaEntrega(tareaId: number): Promise<Documento | null> {
  const entregas = await pedir<Documento[]>(`/api/tareas/${tareaId}/documentos`)
  return entregas.at(-1) ?? null
}

export function entregar(tareaId: number, fichero: File): Promise<Documento> {
  const datos = new FormData()
  datos.append('fichero', fichero)
  return pedir(`/api/tareas/${tareaId}/documentos`, { method: 'POST', body: datos })
}

export const urlDocumento = (id: number) => `/api/documentos/${id}/fichero`
