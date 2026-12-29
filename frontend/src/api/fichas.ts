// Llamadas a la API de la ficha y del estado de una clienta (backend/app/fichas.py, estados.py y asignaciones.py).

import { type EstadoClienta } from './paises.ts'
import { json, pedir } from './peticiones.ts'

export const NIVELES_INGLES = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

export type DatosFicha = {
  nombre: string
  apellidos: string
  email: string
  telefono: string | null
  programa_id: number
  pais_origen_id: number
  pais_destino_id: number
  responsable_id: number | null
  nivel_ingles: string | null
  titulacion: string | null
  objetivo: string | null
  fecha_alta: string
  fecha_prevista_salida: string | null
}

type Contacto = 'nombre' | 'apellidos' | 'email'

export type Ficha = Omit<DatosFicha, Contacto> &
  // Vacíos si está de baja: sus datos personales se borran
  Record<Contacto, string | null> & {
    id: number
    estado: EstadoClienta
    estado_desde: string // el día real del último cambio
    programa: string
    origen: string
    destino: string
    responsable: string | null
    perfil: string | null // el que tiene asignado ahora
  }

export type PersonaEquipo = { id: number; nombre: string }

export const listarEquipo = () => pedir<PersonaEquipo[]>('/api/equipo')
export const verFicha = (id: number) => pedir<Ficha>(`/api/clientas/${id}`)

/** Sin fecha de alta, es hoy. */
export const crearClienta = (datos: Partial<DatosFicha>) =>
  pedir<Ficha>('/api/clientas', json('POST', datos))

/** Solo cambia lo que se envía. */
export const editarFicha = (id: number, cambios: Partial<DatosFicha>) =>
  pedir<Ficha>(`/api/clientas/${id}`, json('PATCH', cambios))

/** Sin fecha, el cambio es de hoy. */
export const cambiarEstado = (id: number, estado: EstadoClienta, fecha?: string) =>
  pedir<Ficha>(`/api/clientas/${id}/estado`, json('PATCH', { estado, fecha }))

/** Quita el último cambio de estado. Se envía cuál, para no deshacer dos con un doble clic. */
export const deshacerEstado = (id: number, estado: EstadoClienta) =>
  pedir<Ficha>(`/api/clientas/${id}/estado/deshacer`, json('POST', { estado }))

/** El perfil que tiene asignado y lo que ha hecho con él. */
export type PerfilActivo = {
  asignacion_id: number
  perfil: string
  pasos_hechos: number
  pasos_omitidos: number
  documentos: number
  documentos_pendientes: number // de revisar
}

export const verPerfilActivo = (id: number) => pedir<PerfilActivo>(`/api/clientas/${id}/perfil`)

/** Se envía lo que se ha visto: si ha cambiado mientras tanto, la API no lo quita. */
export const quitarPerfil = (
  id: number,
  { asignacion_id, pasos_hechos, pasos_omitidos, documentos }: PerfilActivo,
) =>
  pedir<Ficha>(
    `/api/clientas/${id}/perfil/quitar`,
    json('POST', { asignacion_id, pasos_hechos, pasos_omitidos, documentos }),
  )

/** Borra sus datos personales y sus documentos. No se puede deshacer. */
export const darDeBaja = (id: number, fecha?: string) =>
  pedir<Ficha>(`/api/clientas/${id}/baja`, json('POST', { fecha }))
