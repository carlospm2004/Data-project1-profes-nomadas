import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { type Clienta } from '../api/clientas.ts'
import { simularApi } from '../pruebas/api.ts'
import { CLIENTA, PROGRESO } from '../pruebas/datos.ts'
import Clientas from './Clientas.tsx'

const abrir = (ruta = '/clientas') =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Clientas />
    </MemoryRouter>,
  )
const PERFIL = { id: 4, nombre: 'Crèche · España → Irlanda', pasos: 19, anteriores: [] }
const API = {
  'GET /api/clientas': { datos: [CLIENTA] },
  'GET /api/clientas/7/perfiles': { datos: [PERFIL] },
}

async function elegirPerfil() {
  await userEvent.click(await screen.findByRole('button', { name: 'Asignar perfil' }))
  const ventana = screen.getByRole('dialog', { name: 'Asignar perfil' })
  const confirmar = within(ventana).getByRole<HTMLButtonElement>('button', { name: /Confirmar/ })
  expect(confirmar.disabled).toBe(true) // hasta que se elige uno
  await userEvent.selectOptions(await within(ventana).findByRole('combobox'), PERFIL.nombre)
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

test.each([
  ['dejó el 28/12/2026', { perfil_id: 4, seguir_asignacion_id: 5 }, 0, 'Sigue donde lo dejó.'],
  ['dejó el 20/12/2026', { perfil_id: 4, seguir_asignacion_id: 2 }, 0, 'Sigue donde lo dejó.'],
  ['Empezar de cero', { perfil_id: 4 }, 19, 'Se crearon 19 tareas.'],
])('si ya tuvo ese perfil se puede elegir «%s»', async (opcion, enviado, tareas, aviso) => {
  const anteriores = [
    { asignacion_id: 5, fecha_fin: '2026-12-28', pasos_hechos: 3, pasos_omitidos: 0, documentos: 1 },
    { asignacion_id: 2, fecha_fin: '2026-12-20', pasos_hechos: 1, pasos_omitidos: 2, documentos: 0 },
  ]
  const peticiones = simularApi({
    ...API,
    'GET /api/clientas/7/perfiles': { datos: [{ ...PERFIL, anteriores }] },
    'POST /api/clientas/7/asignaciones': {
      estado: 201,
      datos: { asignacion_id: 5, tareas_generadas: tareas },
    },
  })
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: 'Asignar perfil' }))
  const ventana = within(screen.getByRole('dialog'))
  await userEvent.selectOptions(await ventana.findByRole('combobox'), PERFIL.nombre)

  expect(ventana.getAllByRole('radio')).toHaveLength(3)
  expect(ventana.getByText('3 pasos hechos y 1 documento entregado')).toBeTruthy()
  expect(ventana.getByText('1 paso hecho y 2 pasos omitidos')).toBeTruthy()
  // Sale marcado el último
  expect(ventana.getByRole<HTMLInputElement>('radio', { name: /28\/12\/2026/ }).checked).toBe(true)
  await userEvent.click(ventana.getByRole('radio', { name: new RegExp(opcion) }))
  expect(ventana.queryByText(/Se crearán 19 tareas/) !== null).toBe(tareas > 0)
  await userEvent.click(ventana.getByRole('button', { name: /Confirmar/ }))

  expect((await screen.findByRole('status')).textContent).toBe(`Perfil asignado. ${aviso}`)
  expect(peticiones.find(({ peticion }) => peticion.startsWith('POST'))?.datos).toEqual(enviado)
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

const OTRAS: Clienta[] = [
  {
    ...CLIENTA,
    id: 1,
    nombre: 'Lucía',
    apellidos: 'Martín Vega',
    perfil: PERFIL.nombre,
    avance: AVANCE,
  },
  { ...CLIENTA, id: 2, nombre: 'Irene', programa: 'primaria', destino: 'Noruega', responsable: null },
  { ...CLIENTA, id: 3, nombre: null, apellidos: null, estado: 'baja', responsable: 'Marta' },
]

async function abrirVarias() {
  simularApi({ 'GET /api/clientas': { datos: OTRAS } })
  const pantalla = abrir()
  await screen.findByRole('table')
  return pantalla
}
const nombres = () => screen.queryAllByRole('row').slice(1).map((f) => f.querySelector('strong')!.textContent)
const elegir = (filtro: string, opcion: string) =>
  userEvent.selectOptions(screen.getByRole('combobox', { name: filtro }), opcion)

test('busca por nombre sin fijarse en tildes, mayúsculas ni orden', async () => {
  await abrirVarias()

  await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar' }), ' VEGA lucia ')

  expect(nombres()).toEqual(['Lucía Martín Vega'])
  expect(screen.getByText('1 de 3 clientas')).toBeTruthy()
})

test.each([
  ['Programa', 'Primaria', ['Irene Prueba']],
  ['Destino', 'Noruega', ['Irene Prueba']],
  ['Estado', 'De baja', ['Sin nombre']],
  ['Responsable', 'Marta', ['Sin nombre']],
  ['Responsable', 'Sin responsable', ['Irene Prueba']],
  ['Ritmo', 'Necesita un empujón', ['Lucía Martín Vega']],
  ['Plazo', 'Con retraso', ['Lucía Martín Vega']],
  ['Plazo', 'Sin retraso', ['Irene Prueba', 'Sin nombre']],
  ['Perfil', 'Sin perfil', ['Irene Prueba', 'Sin nombre']],
])('filtra por %s: %s', async (filtro, opcion, quedan) => {
  await abrirVarias()

  await elegir(filtro, opcion)

  expect(nombres()).toEqual(quedan)
})

test('los filtros se combinan, y si no queda ninguna lo dice y se pueden limpiar', async () => {
  await abrirVarias()

  await elegir('Programa', 'Crèche')
  expect(nombres()).toHaveLength(2)
  await elegir('Destino', 'Noruega')
  expect(screen.getByText(/Ninguna clienta coincide con estos filtros/)).toBeTruthy()

  await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
  expect(nombres()).toHaveLength(3)
  expect(screen.getByText('3 clientas')).toBeTruthy()
})

test('al volver de una ficha, los filtros siguen puestos', async () => {
  const { unmount } = await abrirVarias()
  await elegir('Programa', 'Primaria')
  unmount()

  await abrirVarias()

  expect(nombres()).toEqual(['Irene Prueba'])
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Programa' }).value).toBe('primaria')
})

test('un filtro recordado que ya no tiene ninguna clienta se sigue viendo', async () => {
  const { unmount } = await abrirVarias()
  await elegir('Programa', 'Primaria')
  unmount()

  simularApi({ 'GET /api/clientas': { datos: [OTRAS[0]] } })
  abrir()

  expect(await screen.findByText('0 de 1 clienta')).toBeTruthy()
  const programa = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Programa' })
  expect(programa.selectedOptions[0].text).toBe('Primaria')
})

test('debajo del nombre sale su responsable', async () => {
  expect((await fila({})).getByText('Carles')).toBeTruthy()
})

test('si ya entregó el documento sale «Por revisar» y no cuenta como retraso', async () => {
  const [paso] = AVANCE.pasos_en_curso
  const clienta = await fila({
    avance: { ...AVANCE, pasos_en_curso: [{ ...paso, por_revisar: true }] },
  })
  expect(clienta.getByText('60 días · 30 previstos · Por revisar')).toBeTruthy()

  await elegir('Plazo', 'Con retraso')

  expect(screen.getByText(/Ninguna clienta coincide/)).toBeTruthy()
})

test('un enlace abre la lista ya filtrada, en lugar de los filtros recordados', async () => {
  const { unmount } = await abrirVarias()
  await elegir('Programa', 'Primaria')
  unmount()

  simularApi({ 'GET /api/clientas': { datos: OTRAS } })
  abrir('/clientas?ritmo=empujon')

  expect(await screen.findByText('1 de 3 clientas')).toBeTruthy()
  expect(nombres()).toEqual(['Lucía Martín Vega'])
  // Y se puede cambiar después
  await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
  expect(nombres()).toHaveLength(3)
})
