import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { type PerfilResumen } from '../api/perfiles.ts'
import { simularApi } from '../pruebas/api.ts'
import Perfiles from './Perfiles.tsx'

const abrir = () => render(<Perfiles />, { wrapper: MemoryRouter })
const IRLANDA: PerfilResumen = {
  id: 1,
  nombre: 'Crèche · España → Irlanda',
  descripcion: 'Primero el trabajo, luego los papeles.',
  activo: true,
  programa_id: 1,
  programa: 'crèche',
  pais_origen_id: 3,
  origen: 'España',
  pais_destino_id: 1,
  destino: 'Irlanda',
  total_fases: 6,
  clientas_activas: 2,
}
const NORUEGA: PerfilResumen = {
  ...IRLANDA,
  id: 2,
  nombre: 'Primaria · España → Noruega',
  programa: 'primaria',
  destino: 'Noruega',
  activo: false,
}
const LISTADO = { 'GET /api/perfiles': { datos: [IRLANDA, NORUEGA] } }
const elegir = async (filtro: string, opcion: string) =>
  userEvent.selectOptions(await screen.findByRole('combobox', { name: filtro }), opcion)

test.each([
  ['Programa', 'Primaria'],
  ['Destino', 'Noruega'],
  ['Estado', 'Desactivados'],
])('filtra por %s: %s', async (filtro, opcion) => {
  simularApi(LISTADO)
  abrir()

  await elegir(filtro, opcion)

  expect(screen.getByText(NORUEGA.nombre)).toBeTruthy()
  expect(screen.queryByText(IRLANDA.nombre)).toBeNull()
  expect(screen.getByText('1 de 2 perfiles · 1 desactivado')).toBeTruthy()
})

test('busca por nombre, y si no hay ninguno lo dice', async () => {
  simularApi(LISTADO)
  abrir()

  await userEvent.type(await screen.findByRole('searchbox'), 'creche')
  expect(screen.queryByText(NORUEGA.nombre)).toBeNull()

  await elegir('Estado', 'Desactivados')
  expect(screen.getByText(/Ningún perfil coincide/)).toBeTruthy()
})

test('un perfil desactivado con «Activos» elegido sale de la lista', async () => {
  simularApi({ ...LISTADO, 'PATCH /api/perfiles/1': { datos: { ...IRLANDA, activo: false } } })
  abrir()
  await elegir('Estado', 'Activos')

  await userEvent.click(screen.getByRole('button', { name: 'Desactivar' }))

  expect(await screen.findByText('0 de 2 perfiles')).toBeTruthy()
})

test('mientras carga lo dice, y sin perfiles invita a añadir el primero', async () => {
  simularApi({ 'GET /api/perfiles': { datos: [] } })
  abrir()

  expect(screen.getByRole('status').textContent).toBe('Cargando perfiles…')
  expect(await screen.findByText('Todavía no hay perfiles. Añade el primero.')).toBeTruthy()
})

test('si los perfiles no cargan, dice qué hacer', async () => {
  simularApi({ 'GET /api/perfiles': { estado: 500 } })
  abrir()

  expect((await screen.findByRole('alert')).textContent).toContain('recargando la página')
})
