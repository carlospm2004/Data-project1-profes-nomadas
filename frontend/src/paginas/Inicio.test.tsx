import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { type Clienta } from '../api/clientas.ts'
import { simularApi } from '../pruebas/api.ts'
import { CLIENTA, METRICAS, PROGRESO, RECORRIDO } from '../pruebas/datos.ts'
import Inicio from './Inicio.tsx'

const URGENTE: Clienta = { ...CLIENTA, perfil: 'Crèche · España → Irlanda', avance: PROGRESO }
const SIN_PERFIL: Clienta = { ...CLIENTA, id: 8, nombre: 'Irene' }
const DOCUMENTO = {
  id: 1,
  nombre_original: 'cv.pdf',
  subido_en: new Date().toISOString(),
  estado: 'pendiente',
  comentario_revision: null,
  cliente_nombre: 'Lucía',
  cliente_apellidos: 'Martín',
  tarea_nombre: 'Subir tu CV',
}
const PERFIL = { id: 4, nombre: 'Crèche · España → Irlanda', pasos: 19, anteriores: [] }

const API = {
  'GET /api/metricas': { datos: METRICAS },
  'GET /api/clientas': { datos: [SIN_PERFIL, URGENTE] },
  'GET /api/documentos?estado=pendiente': { datos: [DOCUMENTO] },
  'GET /api/clientas/7/recorrido': { datos: RECORRIDO },
  'GET /api/clientas/8/recorrido': { datos: { ...RECORRIDO, nombre: 'Irene', fases: [] } },
}

function abrir(cambios = {}) {
  const peticiones = simularApi({ ...API, ...cambios })
  render(<Inicio />, { wrapper: MemoryRouter })
  return peticiones
}

const casos = () => screen.getAllByRole('button').filter((b) => b.className === 'caso')

test('cada número de alerta lleva a su lista de clientas', async () => {
  abrir()

  const enlace = async (nombre: RegExp) =>
    (await screen.findByRole('link', { name: nombre })).getAttribute('href')
  expect(await enlace(/5 Clientas activas/)).toBe('/clientas?estado=activa')
  expect(await enlace(/1 Necesitan un empujón/)).toBe('/clientas?ritmo=empujon')
  // Dos pasos con retraso, pero de la misma clienta
  expect(await enlace(/1 Con un paso atrasado/)).toBe('/clientas?retraso=si')
})

test('sale elegida la más urgente, con su fase, su paso y su retraso', async () => {
  abrir()

  const billete = within(await screen.findByRole('region', { name: 'Marina Prueba' }))
  expect(casos().map((c) => c.querySelector('strong')!.textContent)).toEqual([
    'Marina Prueba',
    'Irene Prueba',
  ])
  expect(await billete.findByText('Fase 2 de 3 · CV y carta')).toBeTruthy()
  expect(billete.getByText('2 de 4 pasos hechos')).toBeTruthy()
  expect(billete.getByText('Depende de un tercero')).toBeTruthy()
  expect(billete.getByText('30 días de retraso')).toBeTruthy()
  expect(billete.getByRole('link', { name: /Ver recorrido/ }).getAttribute('href')).toBe(
    '/clientas/7/recorrido',
  )
})

test('a una sin perfil se le asigna desde aquí y el resumen se vuelve a pedir', async () => {
  const peticiones = abrir({
    'GET /api/clientas/8/perfiles': { datos: [PERFIL] },
    'POST /api/clientas/8/asignaciones': {
      estado: 201,
      datos: { asignacion_id: 1, tareas_generadas: 19 },
    },
  })

  await userEvent.click(await screen.findByRole('button', { name: /Irene Prueba/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Asignar perfil' }))
  const ventana = within(screen.getByRole('dialog'))
  await userEvent.selectOptions(await ventana.findByRole('combobox'), PERFIL.nombre)
  await userEvent.click(ventana.getByRole('button', { name: /Confirmar/ }))

  expect(await screen.findByText(/Irene Prueba ya tiene el perfil/)).toBeTruthy()
  const enviada = peticiones.findIndex(({ peticion }) => peticion.startsWith('POST'))
  expect(peticiones.slice(enviada + 1).map((p) => p.peticion)).toContain('GET /api/clientas')
})

test('los documentos se ven, pero todavía no se revisan desde aquí', async () => {
  abrir()

  expect(await screen.findByText('Subir tu CV')).toBeTruthy()
  expect(screen.getByText('Lucía Martín · Hoy')).toBeTruthy()
  expect(screen.queryByRole('link', { name: /Revisar/ })).toBeNull()
})

test('si hay muchas, salen las cinco primeras y el resto al pedirlas', async () => {
  const muchas = Array.from({ length: 7 }, (_, i) => ({ ...SIN_PERFIL, id: 20 + i }))
  abrir({ 'GET /api/clientas': { datos: muchas }, 'GET /api/clientas/20/recorrido': { datos: RECORRIDO } })

  const verTodas = await screen.findByRole('button', { name: 'Ver las 7' })
  expect(casos()).toHaveLength(5)
  await userEvent.click(verTodas)
  expect(casos()).toHaveLength(7)
})

test('sin nada pendiente, lo dice', async () => {
  abrir({ 'GET /api/clientas': { datos: [] }, 'GET /api/documentos?estado=pendiente': { datos: [] } })

  expect(await screen.findByText(/Nadie necesita tu ayuda/)).toBeTruthy()
  expect(screen.getByText(/No hay ninguno pendiente/)).toBeTruthy()
})

test('mientras carga lo dice, y si falla dice qué hacer', async () => {
  abrir({ 'GET /api/metricas': { estado: 500 } })

  expect(screen.getByRole('status').textContent).toBe('Cargando el resumen…')
  expect((await screen.findByRole('alert')).textContent).toContain('recargando la página')
})

test('si solo falla el recorrido de la elegida, lo demás se ve', async () => {
  abrir({ 'GET /api/clientas/7/recorrido': { estado: 500 } })

  expect((await screen.findByRole('alert')).textContent).toContain('No se ha podido cargar su recorrido')
  expect(screen.getByText('Clientas por fase')).toBeTruthy()
})
