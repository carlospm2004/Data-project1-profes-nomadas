import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, test } from 'vitest'
import { type Fase, type Paso } from '../api/fases.ts'
import { simularApi } from '../pruebas/api.ts'
import { FASE } from '../pruebas/datos.ts'
import FaseFormulario from './FaseFormulario.tsx'

const paso = (id: number, nombre: string): Paso => ({
  id,
  fase_id: 3,
  orden: id,
  nombre,
  tipo: 'marcar',
  depende_de: 'profe',
  bloqueante: false,
  dias_esperados: null,
  contenido_id: null,
  contenido: null,
  hito_id: null,
  hito: null,
  tareas: 0,
})
const con = (...pasos: Paso[]): Fase => ({ ...FASE, pasos, perfiles: [] })
const CV = paso(1, 'Sube tu CV')
const CARTA = paso(2, 'Sube tu carta')
const VER = 'GET /api/fases/3'

function simular(fase: Fase) {
  const respuestas: Parameters<typeof simularApi>[0] = {
    [VER]: { datos: fase },
    'GET /api/paises': { datos: [] },
    'GET /api/contenidos': { datos: [] },
    'GET /api/hitos': { datos: [] },
    'POST /api/fases/3/pasos': { estado: 201, datos: CARTA },
    'DELETE /api/pasos/1': { estado: 204 },
  }
  return { respuestas, peticiones: simularApi(respuestas) }
}

function abrir(ruta = '/fases/3') {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="/fases/:id" element={<FaseFormulario />} />
      </Routes>
    </MemoryRouter>,
  )
}

const boton = (name: string) => screen.findByRole('button', { name })

test('si el paso se añade pero no se actualiza la lista, lo dice y no deja duplicarlo', async () => {
  const { respuestas, peticiones } = simular(con(CV))
  abrir()

  await userEvent.click(await boton('Añadir paso'))
  await userEvent.type(screen.getByLabelText('Nombre del paso'), CARTA.nombre)
  respuestas[VER] = { estado: 500 }
  await userEvent.click(await boton('Añadir el paso'))

  expect((await screen.findByRole('alert')).textContent).toContain('Tu cambio está guardado')
  expect(screen.getByText(CV.nombre)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Añadir paso' })).toBeNull()
  expect((await boton('Editar')).hasAttribute('disabled')).toBe(true)

  respuestas[VER] = { datos: con(CV, CARTA) }
  await userEvent.click(await boton('Actualizar'))

  expect(await screen.findByText(CARTA.nombre)).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(await boton('Añadir paso')).toBeTruthy()
  expect(peticiones.filter(({ peticion }) => peticion.startsWith('POST'))).toHaveLength(1)
})

test('si el paso se quita pero no se actualiza la lista, no dice que ha fallado', async () => {
  const { respuestas } = simular(con(CV))
  abrir()

  await userEvent.click(await boton('Quitar'))
  respuestas[VER] = { estado: 500 }
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar el paso' }))

  expect((await screen.findByRole('alert')).textContent).toContain('Tu cambio está guardado')
  expect(screen.queryByText(/No se ha podido quitar/)).toBeNull()
})

test('si el paso no se puede guardar, lo dice y conserva lo escrito', async () => {
  const { respuestas } = simular(con(CV))
  abrir()

  await userEvent.click(await boton('Añadir paso'))
  await userEvent.type(screen.getByLabelText('Nombre del paso'), CARTA.nombre)
  respuestas['POST /api/fases/3/pasos'] = { estado: 500 }
  await userEvent.click(await boton('Añadir el paso'))

  expect((await screen.findByRole('alert')).textContent).toBe(
    'No se ha podido guardar el paso. Vuelve a intentarlo en un momento.',
  )
  expect(screen.getByLabelText<HTMLInputElement>('Nombre del paso').value).toBe(CARTA.nombre)
})
