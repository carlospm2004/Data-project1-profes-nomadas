import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { type DocumentoPorRevisar } from '../api/documentos.ts'
import { simularApi } from '../pruebas/api.ts'
import Documentos from './Documentos.tsx'

const COLA = 'GET /api/documentos?estado=pendiente'
const DOCUMENTO: DocumentoPorRevisar = {
  id: 8,
  nombre_original: 'titulo-de-prueba.pdf',
  subido_en: '2026-12-29T10:00:00Z',
  estado: 'pendiente',
  comentario_revision: null,
  cliente_nombre: 'Marina',
  cliente_apellidos: 'Prueba',
  tarea_nombre: 'Pide el título y las notas a tu universidad',
  fase_nombre: 'Título y documentación',
  programa: 'primaria',
  pais_destino: 'Irlanda',
}
const abrir = () => render(<Documentos />, { wrapper: MemoryRouter })

test('carga solo la cola pendiente y muestra el contexto de la entrega', async () => {
  const peticiones = simularApi({ [COLA]: { datos: [DOCUMENTO] } })
  abrir()

  expect(screen.getByRole('status').textContent).toBe('Cargando documentos…')
  const tabla = within(await screen.findByRole('table', { name: 'Documentos pendientes de revisión' }))
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByText('1 pendiente de revisar')).toBeTruthy()
  expect(tabla.getByText(DOCUMENTO.tarea_nombre)).toBeTruthy()
  expect(tabla.getByText('Título y documentación')).toBeTruthy()
  expect(tabla.getByText('titulo-de-prueba.pdf')).toBeTruthy()
  expect(tabla.getByText('Marina Prueba')).toBeTruthy()
  expect(tabla.getByText('Primaria · Irlanda')).toBeTruthy()
  expect(tabla.getByText('29/12/2026')).toBeTruthy()
  expect(tabla.getByText('Pendiente de revisar')).toBeTruthy()
  expect(peticiones.map(({ peticion }) => peticion)).toEqual([COLA])
})

test('mantiene el orden de la API, de la primera entrega a la última, incluso en los empates', async () => {
  const entregas = [
    { ...DOCUMENTO, id: 40, nombre_original: 'primero.pdf', subido_en: '2026-12-28T15:00:00Z' },
    { ...DOCUMENTO, id: 8, nombre_original: 'segundo.pdf' },
    { ...DOCUMENTO, id: 9, nombre_original: 'tercero.pdf' },
  ]
  simularApi({ [COLA]: { datos: entregas } })
  abrir()

  const tabla = await screen.findByRole('table')
  const filas = within(tabla).getAllByRole('row').slice(1)
  expect(filas.map((fila) => within(fila).getByText(/\.pdf$/).textContent)).toEqual([
    'primero.pdf', 'segundo.pdf', 'tercero.pdf',
  ])
  expect(screen.getByText('3 pendientes de revisar')).toBeTruthy()
})

test('sin entregas muestra el mensaje de vacío y no una tabla vacía', async () => {
  simularApi({ [COLA]: { datos: [] } })
  abrir()

  expect(await screen.findByText(/No hay documentos pendientes de revisión/)).toBeTruthy()
  expect(screen.getByText('0 pendientes de revisar')).toBeTruthy()
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()
})

test.each([500, 503])('un error %i se explica sin mostrar detalles técnicos', async (estado) => {
  simularApi({ [COLA]: { estado, datos: { detail: 'Detalle técnico del servidor' } } })
  abrir()

  expect((await screen.findByRole('alert')).textContent).toContain('No se han podido cargar los documentos')
  expect(screen.queryByText(/Detalle técnico/)).toBeNull()
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByRole('button', { name: 'Reintentar documentos' })).toBeTruthy()
})

test('una pérdida de conexión también permite reintentar', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  abrir()

  expect((await screen.findByRole('alert')).textContent).toContain('No se han podido cargar los documentos')
  expect(screen.queryByText(/Failed to fetch/)).toBeNull()
  simularApi({ [COLA]: { datos: [DOCUMENTO] } })
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar documentos' }))
  expect(await screen.findByRole('table')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('el reintento espera la respuesta nueva y admite otro fallo antes de recuperarse', async () => {
  const peticiones = simularApi({ [COLA]: { estado: 500 } })
  abrir()
  await screen.findByRole('alert')
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar documentos' }))
  await screen.findByRole('alert')
  expect(peticiones).toHaveLength(2)

  let llegar = () => {}
  const espera = new Promise<void>((resolver) => { llegar = resolver })
  const recuperacion = simularApi({ [COLA]: { datos: [DOCUMENTO], espera } })
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar documentos' }))
  expect(screen.getByRole('status')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Reintentar documentos' })).toBeNull()
  expect(screen.queryByRole('table')).toBeNull()
  await act(async () => llegar())
  expect(await screen.findByRole('table')).toBeTruthy()
  expect(recuperacion).toHaveLength(1)
})

test('una clienta sin contacto se identifica sin mostrar null ni undefined', async () => {
  const sinContacto = {
    ...DOCUMENTO, cliente_nombre: null, cliente_apellidos: null, fase_nombre: null,
  }
  simularApi({ [COLA]: { datos: [sinContacto] } })
  abrir()

  const tabla = within(await screen.findByRole('table'))
  expect(tabla.getByText('Sin nombre')).toBeTruthy()
  expect(tabla.getByText('titulo-de-prueba.pdf')).toBeTruthy()
  expect(tabla.queryByText(/null|undefined/)).toBeNull()
})
