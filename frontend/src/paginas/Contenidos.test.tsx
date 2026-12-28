import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { type Contenido } from '../api/contenidos.ts'
import { simularApi } from '../pruebas/api.ts'
import Contenidos from './Contenidos.tsx'

const DOCUMENTO: Contenido = {
  id: 1,
  tipo: 'documento',
  titulo: 'Plantilla de CV',
  url_externa: null,
  tipo_mime: 'application/pdf',
  tamano_bytes: 2048,
  duracion_seg: null,
  fecha_subida: '2026-09-01',
  tiene_fichero: true,
  pasos: 1,
}
const LISTADO = { 'GET /api/contenidos': { datos: [DOCUMENTO] } }
const FICHERO = '/api/contenidos/1/fichero'

/** Abre la pantalla y pulsa «Ver». Devuelve la pestaña que se abre. */
async function verFichero() {
  const pestana = { location: { href: '' }, close: vi.fn() }
  vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window)
  render(<Contenidos />, { wrapper: MemoryRouter })
  await userEvent.click(await screen.findByRole('button', { name: 'Ver' }))
  return pestana
}

afterEach(() => vi.restoreAllMocks())

test('un fichero que existe se abre en otra pestaña', async () => {
  simularApi({ ...LISTADO, [`HEAD ${FICHERO}`]: {} })
  const pestana = await verFichero()

  await waitFor(() => expect(pestana.location.href).toBe(FICHERO))
  expect(pestana.close).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('un Word se descarga y no deja una pestaña en blanco', async () => {
  const descargas: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    descargas.push(this.getAttribute('href')!)
  })
  const cabeceras = { 'content-disposition': 'attachment; filename="cv.docx"' }
  simularApi({ ...LISTADO, [`HEAD ${FICHERO}`]: { cabeceras } })
  const pestana = await verFichero()

  await waitFor(() => expect(descargas).toEqual([FICHERO]))
  expect(pestana.close).toHaveBeenCalled()
  expect(pestana.location.href).toBe('')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test.each([
  ['no existe', 404, '«Plantilla de CV» no está disponible. Para volver a subirlo, pulsa «Editar».'],
  ['falla', 500, 'No se ha podido abrir «Plantilla de CV». Vuelve a intentarlo en un momento.'],
])('si el fichero %s, lo explica sin salir de la pantalla', async (_, estado, mensaje) => {
  simularApi({ ...LISTADO, [`HEAD ${FICHERO}`]: { estado } })
  const pestana = await verFichero()

  expect((await screen.findByRole('alert')).textContent).toBe(mensaje)
  expect(pestana.close).toHaveBeenCalled()
  expect(pestana.location.href).toBe('') // la respuesta de la API no llega a verse

  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('Plantilla de CV')).toBeTruthy()
})

test('un enlace a otra web se abre directamente', async () => {
  const url = 'https://example.com/'
  const enlace = { ...DOCUMENTO, tipo: 'enlace', url_externa: url, tiene_fichero: false }
  simularApi({ 'GET /api/contenidos': { datos: [enlace] } })
  render(<Contenidos />, { wrapper: MemoryRouter })

  expect((await screen.findByRole('link', { name: 'Ver' })).getAttribute('href')).toBe(url)
})

test('el detalle sale también junto al tipo, para cuando no cabe su columna', async () => {
  const sinTamano = { ...DOCUMENTO, id: 2, titulo: 'Guía sin tamaño', tamano_bytes: null }
  simularApi({ 'GET /api/contenidos': { datos: [DOCUMENTO, sinTamano] } })
  render(<Contenidos />, { wrapper: MemoryRouter })

  const nota = async (titulo: string) => (await screen.findByText(titulo)).nextElementSibling?.textContent
  expect(await nota('Plantilla de CV')).toBe('Documento · 2 KB')
  expect(await nota('Guía sin tamaño')).toBe('Documento') // sin un punto suelto
})

test('se filtra por título, tipo y uso', async () => {
  const video = { ...DOCUMENTO, id: 2, tipo: 'video', titulo: 'Vídeo del CV', pasos: 0 }
  simularApi({ 'GET /api/contenidos': { datos: [DOCUMENTO, video] } })
  render(<Contenidos />, { wrapper: MemoryRouter })
  const elegir = (filtro: string, opcion: string) =>
    userEvent.selectOptions(screen.getByRole('combobox', { name: filtro }), opcion)
  await screen.findByText('2 contenidos · 1 sin usar en ningún paso')

  await elegir('Tipo', 'Vídeos')
  expect(screen.queryByText('Plantilla de CV')).toBeNull()
  await elegir('Uso', 'En algún paso')
  expect(screen.getByText(/Ningún contenido coincide/)).toBeTruthy()

  await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
  await userEvent.type(screen.getByRole('searchbox'), 'plantilla')
  expect(screen.getByText('Plantilla de CV')).toBeTruthy()
  expect(screen.queryByText('Vídeo del CV')).toBeNull()
})

test('mientras carga lo dice, y sin contenidos invita a añadir el primero', async () => {
  simularApi({ 'GET /api/contenidos': { datos: [] } })
  render(<Contenidos />, { wrapper: MemoryRouter })

  expect(screen.getByRole('status').textContent).toBe('Cargando contenidos…')
  expect(await screen.findByText('Todavía no hay contenidos. Añade el primero.')).toBeTruthy()
  expect(screen.queryByRole('searchbox')).toBeNull()
})

test('si los contenidos no cargan, dice qué hacer', async () => {
  simularApi({ 'GET /api/contenidos': { estado: 500 } })
  render(<Contenidos />, { wrapper: MemoryRouter })

  expect((await screen.findByRole('alert')).textContent).toContain('recargando la página')
})
