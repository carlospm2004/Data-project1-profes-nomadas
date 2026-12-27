import { expect, test, vi } from 'vitest'
import { simularApi } from '../pruebas/api.ts'
import { pedir } from './peticiones.ts'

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

test('un error que no es JSON muestra su número', async () => {
  vi.stubGlobal('fetch', async () => new Response('<h1>Bad Gateway</h1>', { status: 502 }))

  await expect(pedir('/api/x')).rejects.toMatchObject({ estado: 502, message: 'Error 502' })
})
