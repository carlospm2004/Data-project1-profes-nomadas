// Los filtros al salir de la tabla y volver, con la aplicación entera.

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import App from './App.tsx'
import { simularApi } from './pruebas/api.ts'
import { CLIENTA, FASE, FICHA, PREGUNTA } from './pruebas/datos.ts'

const CATALOGOS = {
  'GET /api/programas': { datos: [{ id: 1, nombre: 'crèche' }] },
  'GET /api/paises': {
    datos: [
      { id: 1, nombre: 'Irlanda' },
      { id: 3, nombre: 'España' },
    ],
  },
  'GET /api/equipo': { datos: [] },
}
const ENLACE = {
  id: 1,
  tipo: 'enlace',
  titulo: 'Web del registro',
  url_externa: 'https://example.com/',
  tipo_mime: null,
  tamano_bytes: null,
  duracion_seg: null,
  fecha_subida: '2026-09-01',
  tiene_fichero: false,
  pasos: 1,
}

const escribir = (campo: string, texto: string) =>
  userEvent.type(screen.getByRole('textbox', { name: campo }), texto)
const elegir = (campo: string, opcion: string) =>
  userEvent.selectOptions(screen.getByRole('combobox', { name: campo }), opcion)

type Caso = {
  tabla: string
  boton: string
  guardar: string | RegExp
  api: Parameters<typeof simularApi>[0]
  fila: object
  rellenar: () => Promise<void>
}
const CREAR: Caso[] = [
  {
    tabla: 'clientas',
    boton: 'Nueva clienta',
    guardar: 'Crear clienta',
    api: { 'POST /api/clientas': { estado: 201, datos: FICHA }, 'GET /api/clientas/7': { datos: FICHA } },
    fila: CLIENTA,
    async rellenar() {
      await escribir('Nombre', 'Marina')
      await escribir('Apellidos', 'Prueba')
      await escribir('Correo', 'marina@example.com')
      await elegir('Programa', 'Crèche')
      await elegir('País de origen', 'España')
      await elegir('País de destino', 'Irlanda')
    },
  },
  {
    tabla: 'perfiles',
    boton: 'Añadir perfil',
    guardar: /Guardar|Crear/,
    api: { 'GET /api/fases': { datos: [] }, 'POST /api/perfiles': { estado: 201, datos: {} } },
    fila: { id: 1, nombre: 'Uno', programa: 'crèche', destino: 'Irlanda', activo: true },
    async rellenar() {
      await escribir('Nombre', 'Dos')
      await elegir('Programa', 'Crèche')
      await elegir('País de origen', 'España')
      await elegir('País de destino', 'Irlanda')
    },
  },
  {
    tabla: 'fases',
    boton: 'Añadir fase',
    guardar: 'Crear y añadir pasos',
    api: {
      'POST /api/fases': { estado: 201, datos: { ...FASE, pasos: [], perfiles: [] } },
      'GET /api/fases/3': { datos: { ...FASE, pasos: [], perfiles: [] } },
      'GET /api/contenidos': { datos: [] },
      'GET /api/hitos': { datos: [] },
    },
    fila: FASE,
    rellenar: () => escribir('Nombre', 'Dos'),
  },
  {
    tabla: 'contenidos',
    boton: 'Añadir contenido',
    guardar: /Guardar|Crear|Añadir/,
    api: { 'POST /api/contenidos': { estado: 201, datos: ENLACE } },
    fila: ENLACE,
    async rellenar() {
      await userEvent.click(screen.getByRole('radio', { name: 'Enlace' }))
      await escribir('Título', 'Dos')
      await escribir('URL', 'https://example.com/')
    },
  },
  {
    tabla: 'preguntas',
    boton: 'Añadir pregunta',
    guardar: /Guardar|Crear|Añadir/,
    api: {
      'GET /api/preguntas/pasos': { datos: [] },
      'POST /api/preguntas': { estado: 201, datos: PREGUNTA },
    },
    fila: PREGUNTA,
    async rellenar() {
      await escribir('Pregunta', '¿Dos?')
      await escribir('Respuesta', 'Sí.')
    },
  },
]

test.each(CREAR)('al crear algo en $tabla, se quitan sus filtros para que se vea', async (caso) => {
  const { tabla, boton, guardar, api, fila, rellenar } = caso
  const peticiones = simularApi({ ...CATALOGOS, ...api, [`GET /api/${tabla}`]: { datos: [fila] } })
  render(
    <MemoryRouter initialEntries={[`/${tabla}`]}>
      <App />
    </MemoryRouter>,
  )
  await userEvent.type(await screen.findByRole('searchbox'), 'zzz')
  expect(screen.getByText(/^Ning[uú]na? .* coincide con estos filtros/)).toBeTruthy()

  await userEvent.click(screen.getByRole('link', { name: boton }))
  await within(screen.getByRole('main')).findByRole('button', { name: guardar })
  await rellenar()
  await userEvent.click(screen.getByRole('button', { name: guardar }))

  // Que acabe de guardar y se vea la pantalla a la que lleva
  await waitFor(() => expect(screen.queryByRole('button', { name: guardar })).toBeNull())
  await screen.findByRole('heading', { level: 1 })
  const enMenu = screen.getAllByRole('link', { name: new RegExp(`^${tabla}$`, 'i') })[0]
  await userEvent.click(enMenu)
  expect((await screen.findByRole<HTMLInputElement>('searchbox')).value).toBe('')
  expect(screen.queryByText(/coincide con estos filtros/)).toBeNull()
  expect(peticiones.some(({ peticion }) => peticion === `POST /api/${tabla}`)).toBe(true)
})

test('al editar uno, los filtros siguen puestos', async () => {
  simularApi({
    'GET /api/contenidos': { datos: [ENLACE] },
    'GET /api/contenidos/1': { datos: ENLACE },
    'GET /api/contenidos/1/usos': { datos: [] },
    'PATCH /api/contenidos/1': { datos: ENLACE },
  })
  render(
    <MemoryRouter initialEntries={['/contenidos']}>
      <App />
    </MemoryRouter>,
  )
  await userEvent.type(await screen.findByRole('searchbox'), 'web')
  await userEvent.click(screen.getByRole('link', { name: /Editar/ }))
  await userEvent.click(await screen.findByRole('button', { name: /Guardar/ }))

  expect((await screen.findByRole<HTMLInputElement>('searchbox')).value).toBe('web')
})
