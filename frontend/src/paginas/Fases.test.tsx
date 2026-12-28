// Sirve de modelo para las demás pantallas: carga, error, sin datos y una acción.

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { simularApi } from '../pruebas/api.ts'
import { FASE } from '../pruebas/datos.ts'
import Fases from './Fases.tsx'

const abrir = () => render(<Fases />, { wrapper: MemoryRouter })
const LIBRE = { ...FASE, id: 1, nombre: 'Sin estrenar' }
const EN_USO = { ...FASE, id: 2, nombre: 'CV y carta', total_perfiles: 2 }

test('mientras carga lo dice, y después lista las fases', async () => {
  simularApi({ 'GET /api/fases': { datos: [LIBRE, EN_USO] } })
  abrir()

  expect(screen.getByRole('status').textContent).toBe('Cargando fases…')
  expect(await screen.findByRole('table', { name: 'Listado de fases' })).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByText('2 fases · 1 sin usar en ningún perfil')).toBeTruthy()
})

test('sin fases, invita a añadir la primera', async () => {
  simularApi({ 'GET /api/fases': { datos: [] } })
  abrir()

  expect(await screen.findByText('Todavía no hay fases. Añade la primera.')).toBeTruthy()
})

test('si la API falla, muestra el error y deja de cargar', async () => {
  simularApi({ 'GET /api/fases': { estado: 500 } })
  abrir()

  expect((await screen.findByRole('alert')).textContent).toContain('No se han podido cargar')
  expect(screen.queryByRole('status')).toBeNull()
})

test('solo se puede borrar una fase que no se usa, y tras confirmarlo', async () => {
  const peticiones = simularApi({
    'GET /api/fases': { datos: [LIBRE, EN_USO] },
    'DELETE /api/fases/1': { estado: 204 },
  })
  abrir()

  // Hay un único botón «Borrar»: el de la fase libre.
  await userEvent.click(await screen.findByRole('button', { name: 'Borrar' }))
  const ventana = screen.getByRole('dialog', { name: '¿Borrar la fase?' })
  expect(ventana.textContent).toContain('«Sin estrenar»')
  expect(peticiones).toHaveLength(1) // de momento, solo el listado

  await userEvent.click(within(ventana).getByRole('button', { name: 'Borrar la fase' }))

  expect(peticiones[1].peticion).toBe('DELETE /api/fases/1')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText('Sin estrenar')).toBeNull()
  expect(screen.getByText('CV y carta')).toBeTruthy()
})

test('si la API no deja borrarla, la fase sigue y se explica por qué', async () => {
  simularApi({
    'GET /api/fases': { datos: [LIBRE] },
    'DELETE /api/fases/1': { estado: 409, datos: { detail: 'La fase está en uso.' } },
  })
  abrir()

  await userEvent.click(await screen.findByRole('button', { name: 'Borrar' }))
  await userEvent.click(screen.getByRole('button', { name: 'Borrar la fase' }))

  expect((await screen.findByRole('alert')).textContent).toBe('La fase está en uso.')
  expect(screen.getByText('Sin estrenar')).toBeTruthy()
})

test('se filtra por nombre y por país, y las comunes tienen su opción', async () => {
  const deIrlanda = { ...FASE, id: 3, nombre: 'Búsqueda en crèches', pais_id: 1, pais: 'Irlanda' }
  simularApi({ 'GET /api/fases': { datos: [EN_USO, deIrlanda] } })
  abrir()
  const pais = await screen.findByRole('combobox', { name: 'País' })

  await userEvent.selectOptions(pais, 'Irlanda')
  expect(screen.queryByText('CV y carta')).toBeNull()
  expect(screen.getByText('Búsqueda en crèches')).toBeTruthy()

  await userEvent.selectOptions(pais, 'Comunes')
  expect(screen.getByText('CV y carta')).toBeTruthy()
  expect(screen.getByText('1 de 2 fases')).toBeTruthy()

  await userEvent.type(screen.getByRole('searchbox'), 'busqueda')
  expect(screen.getByText(/Ninguna fase coincide/)).toBeTruthy()
})
