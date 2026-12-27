import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { simularApi } from '../pruebas/api.ts'
import { CLIENTA } from '../pruebas/datos.ts'
import Clientas from './Clientas.tsx'

const abrir = () => render(<Clientas />, { wrapper: MemoryRouter })
const PERFIL = { id: 4, nombre: 'Crèche · España → Irlanda', pasos: 19 }
const API = {
  'GET /api/clientas': { datos: [CLIENTA] },
  'GET /api/clientas/7/perfiles': { datos: [PERFIL] },
}

async function elegirPerfil() {
  await userEvent.click(await screen.findByRole('button', { name: 'Asignar perfil' }))
  const ventana = screen.getByRole('dialog', { name: 'Asignar perfil' })
  const confirmar = within(ventana).getByRole<HTMLButtonElement>('button', { name: /Confirmar/ })
  expect(confirmar.disabled).toBe(true) // hasta que se elige uno
  await userEvent.selectOptions(await screen.findByRole('combobox'), PERFIL.nombre)
  expect(ventana.textContent).toContain('Se crearán 19 tareas pendientes.')
  await userEvent.click(confirmar)
}

test('asignar un perfil lo envía a la API y lo pone en la tabla', async () => {
  const peticiones = simularApi({
    ...API,
    'POST /api/clientas/7/asignaciones': { estado: 201, datos: { asignacion_id: 1, tareas_generadas: 19 } },
  })
  abrir()

  await elegirPerfil()

  expect((await screen.findByRole('status')).textContent).toBe('Perfil asignado. Se crearon 19 tareas.')
  expect(peticiones.at(-1)?.datos).toEqual({ perfil_id: 4 })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('cell', { name: PERFIL.nombre })).toBeTruthy()
})

test('si la API rechaza la asignación, la ventana sigue abierta con el motivo', async () => {
  simularApi({
    ...API,
    'POST /api/clientas/7/asignaciones': { estado: 409, datos: { detail: 'Ya tiene un perfil.' } },
  })
  abrir()

  await elegirPerfil()

  expect((await screen.findByRole('alert')).textContent).toBe('Ya tiene un perfil.')
  expect(screen.getByRole('dialog')).toBeTruthy()
})

test('una clienta sin nombre se puede abrir igual', async () => {
  simularApi({ 'GET /api/clientas': { datos: [{ ...CLIENTA, nombre: null, apellidos: null }] } })
  abrir()

  expect(await screen.findByText('Sin nombre')).toBeTruthy()
  const enlace = screen.getByRole('link', { name: /Ver recorrido/ })
  expect(enlace.getAttribute('href')).toBe('/clientas/7/recorrido')
})

test('se puede dar de alta y abrir una ficha, y a una de baja no se le asigna perfil', async () => {
  simularApi({ 'GET /api/clientas': { datos: [{ ...CLIENTA, estado: 'baja' }] } })
  abrir()

  const ficha = await screen.findByRole('link', { name: 'Ver ficha' })
  expect(ficha.getAttribute('href')).toBe('/clientas/7')
  expect(screen.getByRole('link', { name: 'Nueva clienta' }).getAttribute('href')).toBe(
    '/clientas/nueva',
  )
  expect(screen.queryByRole('button', { name: 'Asignar perfil' })).toBeNull()
})
