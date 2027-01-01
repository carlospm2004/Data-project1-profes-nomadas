import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import App from './App.tsx'
import { simularApi } from './pruebas/api.ts'
import { RECORRIDO } from './pruebas/datos.ts'
import { ADMIN, PROFE_ID } from './zonas/usuarios.ts'

const VER_RECORRIDO = `GET /api/clientas/${PROFE_ID}/recorrido?vista=profe`

function abrir(ruta: string) {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <App />
    </MemoryRouter>,
  )
}

const menu = () =>
  within(screen.getByRole('navigation', { name: 'Menú principal' }))
    .getAllByRole('link')
    .map((enlace) => enlace.textContent?.trim())

test('la bandeja se abre directamente en la zona del admin', async () => {
  const peticiones = simularApi({ 'GET /api/documentos?estado=pendiente': { datos: [] } })
  abrir('/documentos')

  expect(screen.getByRole('heading', { name: 'Documentos' })).toBeTruthy()
  expect(await screen.findByText(/No hay documentos pendientes de revisión/)).toBeTruthy()
  expect(menu()).toContain('Clientas')
  expect(peticiones.map(({ peticion }) => peticion)).toEqual(['GET /api/documentos?estado=pendiente'])
})

test('con un clic se pasa de una vista a otra, y cada una tiene su menú', async () => {
  simularApi({ 'GET /api/clientas': { datos: [] }, [VER_RECORRIDO]: { datos: RECORRIDO } })
  abrir('/clientas')
  expect(menu()).toEqual(['Resumen', 'Clientas', 'Métricas', 'Perfiles', 'Fases', 'Contenidos', 'Preguntas', 'Países'])
  expect(screen.getByText(ADMIN.nombre)).toBeTruthy()

  await userEvent.click(screen.getByRole('link', { name: 'Ver como profe' }))
  expect(await screen.findByRole('heading', { name: 'Hola, Marina' })).toBeTruthy()
  expect(menu()).toEqual(['Inicio', 'Proceso', 'Aula', 'Papeles', 'Dudas'])

  await userEvent.click(screen.getByRole('link', { name: 'Ver como admin' }))
  expect(menu()).toContain('Clientas')
  expect(screen.queryByRole('heading', { name: 'Hola, Marina' })).toBeNull()
})

test('la tarjeta de viaje sigue arriba al cambiar de pantalla en el portal', async () => {
  simularApi({ [VER_RECORRIDO]: { datos: RECORRIDO } })
  abrir('/profe')
  expect(await screen.findByText('Fase 2 de 3')).toBeTruthy()

  await userEvent.click(screen.getByRole('link', { name: 'Aula' }))

  expect(screen.getByRole('heading', { name: 'Aula' })).toBeTruthy()
  expect(screen.getByText('Fase 2 de 3')).toBeTruthy()
})

test('la profe sin recorrido ve un mensaje en vez de su fase', async () => {
  simularApi({ [VER_RECORRIDO]: { datos: { ...RECORRIDO, nombre: null, fases: [] } } })
  abrir('/profe')

  expect(await screen.findByText('Estamos preparando tu recorrido.')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Hola' })).toBeTruthy()
})

test('si el recorrido no carga, el portal lo dice y conserva el menú', async () => {
  simularApi({ [VER_RECORRIDO]: { estado: 500 } })
  abrir('/profe')

  expect((await screen.findByRole('alert')).textContent).toContain('No hemos podido cargar')
  expect(menu()).toContain('Proceso')
})

test.each([
  ['/no-existe', '/'],
  ['/profe/no-existe', '/profe'],
])('en %s, el botón vuelve al inicio de su zona', async (ruta, inicio) => {
  simularApi({ [VER_RECORRIDO]: { datos: RECORRIDO } })
  abrir(ruta)

  expect(await screen.findByRole('heading', { name: 'Esta página no existe' })).toBeTruthy()
  const volver = screen.getByRole('link', { name: 'Volver al inicio' })
  expect(volver.getAttribute('href')).toBe(inicio)
})

test('en el móvil, el menú del panel se cierra al cambiar de página', async () => {
  simularApi({ 'GET /api/clientas': { datos: [] }, 'GET /api/fases': { datos: [] } })
  abrir('/clientas')

  await userEvent.click(screen.getByRole('button', { name: 'Abrir el menú' }))
  expect(screen.getByRole('button', { name: 'Cerrar el menú' })).toBeTruthy()

  await userEvent.click(screen.getByRole('link', { name: 'Fases' }))
  expect(screen.getByRole('button', { name: 'Abrir el menú' })).toBeTruthy()
})
