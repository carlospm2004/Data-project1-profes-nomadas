import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { simularApi } from '../pruebas/api.ts'
import { METRICAS } from '../pruebas/datos.ts'
import Metricas from './Metricas.tsx'

const pais = (id: number, nombre: string, activa: number) => ({
  id,
  nombre,
  codigo_iso: 'XX',
  clientas_destino: { activa, pausada: 0, colocada: 0, baja: 0 },
  clientas_origen: 0,
  perfiles: [],
})
const API = {
  'GET /api/metricas': { datos: METRICAS },
  'GET /api/programas': { datos: [{ id: 2, nombre: 'primaria' }] },
  'GET /api/paises/resumen': { datos: [pais(1, 'Irlanda', 5), pais(3, 'España', 0)] },
  'GET /api/equipo': { datos: [{ id: 3, nombre: 'Marta' }] },
}

function abrir(cambios = {}) {
  const peticiones = simularApi({ ...API, ...cambios })
  render(<Metricas />, { wrapper: MemoryRouter })
  return peticiones
}

const bloque = async (titulo: string) =>
  within((await screen.findByRole('heading', { name: titulo })).closest('section')!)

test('cada media dice cuántas clientas incluye, y con pocas no se da', async () => {
  abrir()

  const perfiles = (await bloque('Avance medio por perfil')).getAllByRole('listitem')
  expect(perfiles.map((fila) => fila.textContent)).toEqual([
    'Crèche · España → Irlanda5 clientas33 %',
    'Primaria · España → Noruega1 clientaPocos datos',
  ])
  const final = (await bloque('Cómo terminan los recorridos')).getAllByRole('listitem')
  expect(final[0].textContent).toBe('Terminan (colocadas)2 de 3 clientasPocos datos')
})

test('el tiempo por paso enseña los que tienen datos, y los demás al pedirlos', async () => {
  abrir()

  const tiempos = await bloque('Tiempo por paso')
  const filas = () => tiempos.getAllByRole('row').slice(1).map((f) => f.textContent)
  expect(filas()).toEqual([
    'Subir tu CVCV y carta · hecho 6 veces7 d12,5 d (más de lo esperado)14 d16,4 d',
  ])
  await userEvent.click(tiempos.getByRole('button', { name: 'Ver todos (2)' }))
  expect(filas()[1]).toBe('Busca pisoMudanza a Irlanda · hecho 2 veces30 dPocos datos')
})

test('los pasos con retraso llevan su fase y un enlace a sus clientas', async () => {
  abrir()

  const atascos = await bloque('Pasos con más retrasos')
  expect(atascos.getByText('Mudanza a Irlanda')).toBeTruthy()
  expect(atascos.getByRole('link', { name: /Ver las clientas/ }).getAttribute('href')).toBe(
    '/clientas?retraso=si',
  )
})

test('al filtrar se piden otra vez, y los enlaces conservan los filtros', async () => {
  const peticiones = abrir({
    'GET /api/metricas?programa_id=2': { datos: METRICAS },
    'GET /api/metricas?programa_id=2&responsable_id=3': { datos: { ...METRICAS, clientas: 4 } },
  })
  await screen.findByText('9 clientas')

  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Programa' }), 'Primaria')
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Responsable' }), 'Marta')

  expect(await screen.findByText('4 clientas')).toBeTruthy()
  expect(peticiones.at(-1)?.peticion).toBe('GET /api/metricas?programa_id=2&responsable_id=3')
  expect(screen.getByRole('link', { name: /Necesita un empujón/ }).getAttribute('href')).toBe(
    '/clientas?programa=primaria&responsable=Marta&ritmo=empujon',
  )
})

test('en el destino solo salen los países a los que va alguna clienta', async () => {
  abrir()
  await screen.findByRole('option', { name: 'Irlanda' })

  expect(screen.queryByRole('option', { name: 'España' })).toBeNull()
})

test('mientras carga lo dice, y sin clientas también', async () => {
  abrir({ 'GET /api/metricas': { datos: { ...METRICAS, clientas: 0 } } })

  expect(screen.getByRole('status').textContent).toBe('Cargando las métricas…')
  expect(await screen.findByText('Todavía no hay clientas.')).toBeTruthy()
})

test('si fallan con un filtro lo dice, y al quitarlo se vuelven a ver', async () => {
  abrir()
  await screen.findByText('9 clientas')
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Programa' }), 'Primaria')
  expect((await screen.findByRole('alert')).textContent).toContain('recargando la página')

  await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))

  expect(await screen.findByText('9 clientas')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})
