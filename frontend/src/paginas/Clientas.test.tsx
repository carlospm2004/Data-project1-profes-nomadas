import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { type Clienta } from '../api/clientas.ts'
import { simularApi } from '../pruebas/api.ts'
import { CLIENTA, PROGRESO } from '../pruebas/datos.ts'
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

test('asignar un perfil lo envía a la API y vuelve a pedir la lista', async () => {
  const peticiones = simularApi({
    ...API,
    'POST /api/clientas/7/asignaciones': { estado: 201, datos: { asignacion_id: 1, tareas_generadas: 19 } },
  })
  abrir()

  await elegirPerfil()

  expect((await screen.findByRole('status')).textContent).toBe('Perfil asignado. Se crearon 19 tareas.')
  const enviada = peticiones.findIndex(({ peticion }) => peticion.startsWith('POST'))
  expect(peticiones[enviada].datos).toEqual({ perfil_id: 4 })
  expect(peticiones.slice(enviada + 1).map((p) => p.peticion)).toEqual(['GET /api/clientas'])
  expect(screen.queryByRole('dialog')).toBeNull()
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

const AVANCE = PROGRESO // trae lo mismo que la lista, y algo más

async function fila(datos: Partial<Clienta>) {
  simularApi({
    'GET /api/clientas': { datos: [{ ...CLIENTA, perfil: PERFIL.nombre, avance: AVANCE, ...datos }] },
  })
  abrir()
  return within((await screen.findByText('Marina Prueba')).closest('tr')!)
}

test('la lista enseña el paso actual con su retraso, el avance y el ritmo', async () => {
  const clienta = await fila({})

  expect(clienta.getByText('Tarea 3')).toBeTruthy()
  expect(clienta.getByText('60 días · 30 previstos · Con retraso')).toBeTruthy()
  expect(clienta.getByText('2/4')).toBeTruthy()
  expect(clienta.getByText('Necesita un empujón')).toBeTruthy()
})

test('con dos fases a la vez salen sus dos pasos, y sin plazo no se compara', async () => {
  const [paso] = AVANCE.pasos_en_curso
  const otro = { ...paso, tarea_id: 9, nombre: 'Otro paso', dias: 1, dias_esperados: null, dias_retraso: null }
  const clienta = await fila({ avance: { ...AVANCE, pasos_en_curso: [paso, otro] } })

  expect(clienta.getAllByRole('listitem')).toHaveLength(2)
  expect(clienta.getByText('1 día')).toBeTruthy()
})

test('en pausa no se habla de retrasos', async () => {
  const [paso] = AVANCE.pasos_en_curso
  const clienta = await fila({
    estado: 'pausada',
    avance: { ...AVANCE, pasos_en_curso: [{ ...paso, dias_retraso: null }], ritmo: null },
  })

  expect(clienta.getAllByText('En pausa')).toHaveLength(2) // su estado y su paso
  expect(clienta.queryByText(/previstos/)).toBeNull()
})

test.each([
  ['colocada', 4, 'Recorrido terminado'],
  ['baja', 2, 'Recorrido cerrado'],
] as const)('una clienta %s con %i de 4 pasos: %s', async (estado, pasos_hechos, texto) => {
  const clienta = await fila({
    estado,
    perfil: null,
    avance: { pasos_hechos, pasos_total: 4, pasos_en_curso: [], ritmo: null },
  })

  expect(clienta.getByText(texto)).toBeTruthy()
})

test('mientras carga lo dice, y si no hay clientas también', async () => {
  simularApi({ 'GET /api/clientas': { datos: [] } })
  abrir()

  expect(screen.getByRole('status').textContent).toBe('Cargando clientas…')
  expect(await screen.findByText('Todavía no hay clientas.')).toBeTruthy()
})

test('si la lista no carga, dice qué hacer', async () => {
  simularApi({ 'GET /api/clientas': { estado: 500 } })
  abrir()

  expect((await screen.findByRole('alert')).textContent).toContain('recargando la página')
})
