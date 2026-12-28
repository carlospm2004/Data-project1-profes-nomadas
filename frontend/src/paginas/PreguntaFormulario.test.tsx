import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, test } from 'vitest'
import { simularApi } from '../pruebas/api.ts'
import { PREGUNTA } from '../pruebas/datos.ts'
import PreguntaFormulario from './PreguntaFormulario.tsx'

const SEGUNDA = { ...PREGUNTA, id: 2, pregunta: '¿Y si me atasco?', orden: 2 }
const DEL_CV = { ...PREGUNTA, id: 3, paso_id: 8, paso: 'Subir tu CV', fase: 'CV y carta' }
const DATOS = {
  'GET /api/preguntas': { datos: [PREGUNTA, SEGUNDA, DEL_CV] },
  'GET /api/preguntas/pasos': {
    datos: [
      { id: 8, nombre: 'Subir tu CV', fase_id: 2, fase: 'CV y carta' },
      { id: 9, nombre: 'Buscar piso', fase_id: 3, fase: 'Llegada' },
    ],
  },
}

function abrir(ruta: string) {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="/preguntas" element={<p>Listado</p>} />
        <Route path="/preguntas/nueva" element={<PreguntaFormulario />} />
        <Route path="/preguntas/:id" element={<PreguntaFormulario />} />
      </Routes>
    </MemoryRouter>,
  )
}

const posicion = () => screen.getByLabelText<HTMLSelectElement>(/^Posición/)
const posiciones = () => [...posicion().options].map((o) => o.textContent)

test('una pregunta nueva sale visible, general y la última', async () => {
  const peticiones = simularApi({ ...DATOS, 'POST /api/preguntas': { estado: 201, datos: PREGUNTA } })
  abrir('/preguntas/nueva')
  await userEvent.type(await screen.findByLabelText('Pregunta'), '¿Cuánto cuesta?')
  await userEvent.type(screen.getByLabelText('Respuesta'), 'Depende.')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

  expect(await screen.findByText('Listado')).toBeTruthy()
  expect(peticiones.at(-1)).toEqual({
    peticion: 'POST /api/preguntas',
    datos: {
      pregunta: '¿Cuánto cuesta?',
      respuesta: 'Depende.',
      activa: true,
      paso_id: null,
      orden: 3,
    },
  })
})

test('las posiciones dependen de dónde aparece', async () => {
  simularApi(DATOS)
  abrir('/preguntas/1')
  const donde = await screen.findByLabelText(/^Dónde aparece/)
  expect(posiciones()).toEqual(['1 de 2', '2 de 2'])

  await userEvent.selectOptions(donde, 'Subir tu CV')
  expect(posiciones()).toEqual(['1 de 2', '2 de 2'])
  expect(posicion().value).toBe('2')
  await userEvent.selectOptions(donde, 'Buscar piso')
  expect(posiciones()).toEqual(['1 de 1'])
  await userEvent.selectOptions(donde, 'General') // vuelve a su posición
  expect(posicion().value).toBe('1')
})

test('al editar se guardan los cambios', async () => {
  const peticiones = simularApi({ ...DATOS, 'PATCH /api/preguntas/1': { datos: PREGUNTA } })
  abrir('/preguntas/1')
  await userEvent.selectOptions(await screen.findByLabelText(/^Posición/), '2 de 2')
  await userEvent.click(screen.getByLabelText('Visible para las profes'))
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

  expect(await screen.findByText('Listado')).toBeTruthy()
  const { pregunta, respuesta } = PREGUNTA
  expect(peticiones.at(-1)?.datos).toEqual({
    pregunta,
    respuesta,
    activa: false,
    paso_id: null,
    orden: 2,
  })
})

test('una pregunta de un paso quitado puede seguir en él', async () => {
  const quitada = { ...DEL_CV, paso_id: 5, paso: 'Paso antiguo', paso_retirado: true }
  simularApi({ ...DATOS, 'GET /api/preguntas': { datos: [quitada] } })
  abrir('/preguntas/3')
  const donde = await screen.findByLabelText<HTMLSelectElement>(/^Dónde aparece/)
  expect(donde.selectedOptions[0].textContent).toBe('Paso antiguo (quitado)')
})

test('si no se puede guardar, lo explica sin borrar lo escrito', async () => {
  const detail = 'La respuesta no puede estar vacía.'
  simularApi({ ...DATOS, 'PATCH /api/preguntas/1': { estado: 422, datos: { detail } } })
  abrir('/preguntas/1')
  await userEvent.type(await screen.findByLabelText('Pregunta'), ' (nuevo)')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

  expect((await screen.findByRole('alert')).textContent).toBe(detail)
  expect(screen.getByLabelText<HTMLInputElement>('Pregunta').value).toMatch(/\(nuevo\)$/)
})

test('borra después de confirmar', async () => {
  const peticiones = simularApi({ ...DATOS, 'DELETE /api/preguntas/1': { estado: 204 } })
  abrir('/preguntas/1')
  await userEvent.click(await screen.findByRole('button', { name: 'Borrar pregunta' }))
  expect(peticiones.some((p) => p.peticion.startsWith('DELETE'))).toBe(false)

  await userEvent.click(screen.getByRole('button', { name: 'Borrar la pregunta' }))
  expect(await screen.findByText('Listado')).toBeTruthy()
})

test('si no se puede borrar, lo explica y sigue en el formulario', async () => {
  simularApi({ ...DATOS, 'DELETE /api/preguntas/1': { estado: 500 } })
  abrir('/preguntas/1')
  await userEvent.click(await screen.findByRole('button', { name: 'Borrar pregunta' }))
  await userEvent.click(screen.getByRole('button', { name: 'Borrar la pregunta' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/^No se ha podido borrar/)
})

test('mientras carga, lo dice', () => {
  simularApi({ ...DATOS, 'GET /api/preguntas': { espera: new Promise(() => {}) } })
  abrir('/preguntas/1')
  expect(screen.getByRole('status').textContent).toBe('Cargando…')
})

test.each([
  ['no existe', '/preguntas/99', {}, 'La pregunta no existe.'],
  ['no carga', '/preguntas/1', { 'GET /api/preguntas/pasos': { estado: 500 } }, /recargando la página/],
])('si la pregunta %s, lo dice', async (_, ruta, respuestas, mensaje) => {
  simularApi({ ...DATOS, ...respuestas })
  abrir(ruta)
  expect((await screen.findByRole('alert')).textContent).toMatch(mensaje)
  expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull()
})
