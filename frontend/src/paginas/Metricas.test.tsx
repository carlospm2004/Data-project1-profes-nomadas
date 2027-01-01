import { act, render, screen, waitFor, within } from '@testing-library/react'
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

function demorar() {
  let llegar = () => {}
  const espera = new Promise<void>((resolver) => { llegar = resolver })
  return { espera, llegar }
}

const SELECCIONES = [
  {
    campo: 'Programa', valor: 'Primaria', consulta: 'programa_id=2',
    enlace: 'programa=primaria', catalogo: '/api/programas',
  },
  {
    campo: 'Destino', valor: 'Irlanda', consulta: 'pais_destino_id=1',
    enlace: 'destino=Irlanda', catalogo: '/api/paises/resumen',
  },
  {
    campo: 'Responsable', valor: 'Marta', consulta: 'responsable_id=3',
    enlace: 'responsable=Marta', catalogo: '/api/equipo',
  },
]

/** Como al volver a Métricas: se recuerda lo elegido en la visita anterior. */
async function recordarSeleccion(campo: string, valor: string, consulta: string) {
  simularApi({ ...API, [`GET /api/metricas?${consulta}`]: { datos: { ...METRICAS, clientas: 4 } } })
  const vista = render(<Metricas />, { wrapper: MemoryRouter })
  await screen.findByText('9 clientas')
  await userEvent.selectOptions(screen.getByRole('combobox', { name: campo }), valor)
  await screen.findByText('4 clientas')
  vista.unmount()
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

test.each(SELECCIONES)('al cambiar $campo oculta cifras y enlaces mientras carga', async ({
  campo, valor, consulta, enlace,
}) => {
  const demora = demorar()
  const nuevos = {
    ...METRICAS,
    clientas: 4,
    proceso: {
      ...METRICAS.proceso,
      por_estado: { activa: 2, pausada: 0, colocada: 1, baja: 1 },
    },
  }
  abrir({ [`GET /api/metricas?${consulta}`]: { datos: nuevos, espera: demora.espera } })
  await screen.findByText('9 clientas')

  await userEvent.selectOptions(screen.getByRole('combobox', { name: campo }), valor)

  expect(screen.queryByText('9 clientas')).toBeNull()
  expect(screen.queryByRole('region', { name: 'Clientas por estado' })).toBeNull()
  expect(screen.queryAllByRole('link')).toHaveLength(0)
  expect(screen.getByRole('status').textContent).toContain('Actualizando')

  await act(async () => demora.llegar())
  await screen.findByText('4 clientas')
  const activas = screen.getByRole('link', { name: /Activas/ })
  expect(activas.textContent).toContain('2')
  expect(activas.getAttribute('href')).toBe(`/clientas?${enlace}&estado=activa`)
})

test.each([200, 500])('una respuesta anterior (%i) no sustituye los datos de la selección actual', async (estado) => {
  const demora = demorar()
  abrir({
    'GET /api/metricas?programa_id=2': { datos: METRICAS, estado, espera: demora.espera },
    'GET /api/metricas?programa_id=2&responsable_id=3': { datos: { ...METRICAS, clientas: 4 } },
  })
  await screen.findByText('9 clientas')
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Programa' }), 'Primaria')
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Responsable' }), 'Marta')
  await screen.findByText('4 clientas')

  await act(async () => demora.llegar())

  expect(screen.getByText('4 clientas')).toBeTruthy()
  expect(screen.queryByText('9 clientas')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('link', { name: /Activas/ }).getAttribute('href')).toBe(
    '/clientas?programa=primaria&responsable=Marta&estado=activa',
  )
})

test('al volver a una selección anterior espera su nueva respuesta, también al limpiar filtros', async () => {
  const demora = demorar()
  const inicial = { datos: METRICAS, espera: undefined as Promise<void> | undefined }
  abrir({
    'GET /api/metricas': inicial,
    'GET /api/metricas?programa_id=2': { espera: new Promise(() => {}) },
  })
  await screen.findByText('9 clientas')
  inicial.espera = demora.espera
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Programa' }), 'Primaria')
  await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))

  expect(screen.queryByText('9 clientas')).toBeNull()
  expect(screen.queryAllByRole('link')).toHaveLength(0)
  expect(screen.getByRole('status').textContent).toContain('Actualizando')

  await act(async () => demora.llegar())
  await screen.findByText('9 clientas')
  expect(screen.getByRole('link', { name: /Activas/ }).getAttribute('href')).toBe('/clientas?estado=activa')
})

test.each(SELECCIONES)('espera al catálogo de $campo antes de mostrar enlaces', async ({
  campo, valor, consulta, enlace, catalogo,
}) => {
  await recordarSeleccion(campo, valor, consulta)
  const demora = demorar()
  const respuesta = API[`GET ${catalogo}` as keyof typeof API]
  abrir({
    [`GET /api/metricas?${consulta}`]: { datos: { ...METRICAS, clientas: 4 } },
    [`GET ${catalogo}`]: { ...respuesta, espera: demora.espera },
  })

  expect(screen.getByRole('status')).toBeTruthy()
  expect(screen.queryAllByRole('link')).toHaveLength(0)
  await act(async () => { await Promise.resolve() })
  expect(screen.queryAllByRole('link')).toHaveLength(0)

  await act(async () => demora.llegar())
  await screen.findByText('4 clientas')
  expect(screen.getByRole('link', { name: /Activas/ }).getAttribute('href')).toBe(
    `/clientas?${enlace}&estado=activa`,
  )
})

test.each(SELECCIONES)('avisa y reintenta el catálogo de $campo sin perder la selección', async ({
  campo, valor, consulta, enlace, catalogo,
}) => {
  await recordarSeleccion(campo, valor, consulta)
  const fallo = { estado: 500 }
  abrir({
    [`GET /api/metricas?${consulta}`]: { datos: { ...METRICAS, clientas: 4 } },
    [`GET ${catalogo}`]: fallo,
  })
  expect((await screen.findByRole('alert')).textContent).toContain('filtros')
  expect(screen.queryAllByRole('link')).toHaveLength(0)

  // Otro fallo no elimina el aviso ni impide volver a intentarlo.
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar filtros' }))
  await screen.findByRole('alert')
  const demora = demorar()
  const respuesta = API[`GET ${catalogo}` as keyof typeof API]
  const peticiones = simularApi({ ...API, [`GET ${catalogo}`]: { ...respuesta, espera: demora.espera } })
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar filtros' }))
  expect(screen.getByRole('status')).toBeTruthy()
  expect(screen.queryAllByRole('link')).toHaveLength(0)

  await act(async () => demora.llegar())
  await screen.findByText('4 clientas')
  expect(screen.queryByRole('alert')).toBeNull()
  const elegido = screen.getByRole('combobox', { name: campo }) as HTMLSelectElement
  expect(elegido.selectedOptions[0].textContent).toBe(valor)
  expect(screen.getByRole('link', { name: /Activas/ }).getAttribute('href')).toBe(
    `/clientas?${enlace}&estado=activa`,
  )
  expect(peticiones.some(({ peticion }) => peticion.startsWith('GET /api/metricas'))).toBe(false)
})

test.each(SELECCIONES)('avisa si $campo ya no existe y permite limpiar el filtro', async ({
  campo, valor, consulta, catalogo,
}) => {
  await recordarSeleccion(campo, valor, consulta)
  abrir({
    [`GET /api/metricas?${consulta}`]: { datos: { ...METRICAS, clientas: 4 } },
    [`GET ${catalogo}`]: { datos: [] },
  })

  expect((await screen.findByRole('alert')).textContent).toContain('limpia los filtros')
  expect(screen.queryAllByRole('link')).toHaveLength(0)
  const elegido = screen.getByRole('combobox', { name: campo }) as HTMLSelectElement
  expect(elegido.selectedOptions[0].textContent).toBe('Ya no disponible')
  await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  await screen.findByText('9 clientas')
  expect(screen.getByRole('link', { name: /Activas/ }).getAttribute('href')).toBe('/clientas?estado=activa')
})
