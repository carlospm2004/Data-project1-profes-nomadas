import { expect, test, vi } from 'vitest'
import { simularApi } from '../pruebas/api.ts'
import { ErrorApi, mensajeCarga, mensajeError, pedir } from './peticiones.ts'

test('devuelve los datos, o nada si la respuesta viene vacía', async () => {
  simularApi({ 'GET /api/x': { datos: [1, 2] }, 'DELETE /api/x': { estado: 204 } })

  expect(await pedir('/api/x')).toEqual([1, 2])
  expect(await pedir('/api/x', { method: 'DELETE' })).toBeUndefined()
})

test.each([
  ['el mensaje del backend', { detail: 'La fase está en uso.' }, 'La fase está en uso.'],
  ['un aviso general si falla la validación', { detail: [{}] }, 'Revisa los campos del formulario.'],
])('en un error muestra %s', async (_, datos, mensaje) => {
  simularApi({ 'GET /api/x': { estado: 409, datos } })

  await expect(pedir('/api/x')).rejects.toMatchObject({ estado: 409, message: mensaje })
})

test('un error que no es JSON llega sin mensaje', async () => {
  vi.stubGlobal('fetch', async () => new Response('<h1>Bad Gateway</h1>', { status: 502 }))

  await expect(pedir('/api/x')).rejects.toMatchObject({ estado: 502, message: '' })
})

test('en pantalla sale lo que explica la API, y nunca un error técnico', () => {
  const mensaje = (e: unknown) => mensajeError(e, 'No se ha podido borrar.')
  const general = 'No se ha podido borrar. Vuelve a intentarlo en un momento.'

  expect(mensaje(new ErrorApi(409, 'La fase está en uso.'))).toBe('La fase está en uso.')
  expect(mensaje(new ErrorApi(413, ''))).toBe(general)
  expect(mensaje(new ErrorApi(500, 'Internal Server Error'))).toBe(general)
  expect(mensaje(new TypeError('Failed to fetch'))).toBe(general) // sin conexión
})

test('al cargar una pantalla, de la API solo se enseña que algo no existe', () => {
  const mensaje = (e: unknown) => mensajeCarga(e, 'No se ha podido cargar la fase.')
  const general = 'No se ha podido cargar la fase. Vuelve a intentarlo recargando la página.'

  expect(mensaje(new ErrorApi(404, 'La fase no existe.'))).toBe('La fase no existe.')
  // Una dirección como /fases/abc: no hay ningún formulario que revisar
  expect(mensaje(new ErrorApi(422, 'Revisa los campos del formulario.'))).toBe(general)
  expect(mensaje(new TypeError('Failed to fetch'))).toBe(general)
})
