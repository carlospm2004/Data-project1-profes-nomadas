import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { simularApi } from '../pruebas/api.ts'
import { PREGUNTA } from '../pruebas/datos.ts'
import Preguntas from './Preguntas.tsx'

const DEL_CV = {
  ...PREGUNTA,
  id: 2,
  pregunta: '¿En qué formato subo el CV?',
  respuesta: 'En PDF.',
  activa: false,
  paso_id: 8,
  paso: 'Subir tu CV',
  fase: 'CV y carta',
}
const LISTADO = 'GET /api/preguntas'
const abrir = () => render(<Preguntas />, { wrapper: MemoryRouter })
const titulos = () => screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent)

test('enseña dónde aparece cada pregunta y si está visible', async () => {
  simularApi({ [LISTADO]: { datos: [PREGUNTA, DEL_CV] } })
  abrir()

  const [general, delPaso] = await screen.findAllByRole('listitem')
  expect(general.textContent).toContain('General')
  expect(general.textContent).toContain('Visible')
  expect(delPaso.textContent).toContain('Subir tu CV')
  expect(delPaso.textContent).toContain('Oculta')
  expect(screen.getByText('2 preguntas')).toBeTruthy()
  expect(
    screen.getByRole('link', { name: `Editar «${DEL_CV.pregunta}»` }).getAttribute('href'),
  ).toBe('/preguntas/2')
})

test('avisa de las preguntas de un paso quitado', async () => {
  simularApi({ [LISTADO]: { datos: [{ ...DEL_CV, paso_retirado: true }] } })
  abrir()
  expect(await screen.findByText(/^Paso quitado/)).toBeTruthy()
})

test('mientras carga, lo dice', () => {
  simularApi({ [LISTADO]: { espera: new Promise(() => {}) } })
  abrir()
  expect(screen.getByRole('status').textContent).toBe('Cargando preguntas…')
})

test('sin preguntas, invita a añadir la primera', async () => {
  simularApi({ [LISTADO]: { datos: [] } })
  abrir()
  expect(await screen.findByText(/Todavía no hay preguntas frecuentes/)).toBeTruthy()
  expect(screen.queryByLabelText('Buscar')).toBeNull()
})

test('si no carga, dice qué hacer', async () => {
  simularApi({ [LISTADO]: { estado: 500 } })
  abrir()
  expect((await screen.findByRole('alert')).textContent).toMatch(/recargando la página/)
})

test('oculta una pregunta sin salir de la lista', async () => {
  const peticiones = simularApi({
    [LISTADO]: { datos: [PREGUNTA] },
    'PATCH /api/preguntas/1': { datos: { ...PREGUNTA, activa: false } },
  })
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: /^Ocultar/ }))

  expect(await screen.findByRole('button', { name: /^Mostrar/ })).toBeTruthy()
  expect(screen.getByText('Oculta')).toBeTruthy()
  expect(peticiones.at(-1)?.datos).toEqual({ activa: false })
})

test('si no se puede ocultar, lo explica y sigue visible', async () => {
  simularApi({ [LISTADO]: { datos: [PREGUNTA] }, 'PATCH /api/preguntas/1': { estado: 500 } })
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: /^Ocultar/ }))

  expect((await screen.findByRole('alert')).textContent).toMatch(/^No se ha podido cambiar/)
  expect(screen.getByText('Visible')).toBeTruthy()
})

test('busca en la pregunta y en la respuesta, sin importar tildes ni mayúsculas', async () => {
  simularApi({ [LISTADO]: { datos: [PREGUNTA, DEL_CV] } })
  abrir()
  const buscar = await screen.findByLabelText('Buscar')

  await userEvent.type(buscar, 'CRECHE')
  expect(titulos()).toEqual([PREGUNTA.pregunta])
  await userEvent.clear(buscar)
  await userEvent.type(buscar, 'formato')
  expect(titulos()).toEqual([DEL_CV.pregunta])
})

test('los filtros se combinan y se limpian', async () => {
  simularApi({ [LISTADO]: { datos: [PREGUNTA, DEL_CV] } })
  abrir()
  const donde = await screen.findByLabelText('Dónde aparece')

  // Los pasos salen debajo de su fase
  expect(within(donde).getByRole('group', { name: 'CV y carta' }).textContent).toBe('Subir tu CV')
  await userEvent.selectOptions(donde, 'Subir tu CV')
  expect(titulos()).toEqual([DEL_CV.pregunta])
  await userEvent.selectOptions(screen.getByLabelText('Estado'), 'Visibles')
  expect(titulos()).toEqual([])
  expect(screen.getByText(/^Ninguna pregunta coincide con estos filtros/)).toBeTruthy()
  await userEvent.selectOptions(donde, 'Generales')
  expect(titulos()).toEqual([PREGUNTA.pregunta])
  expect(screen.getByText('1 de 2 preguntas')).toBeTruthy()

  await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
  expect(titulos()).toHaveLength(2)
})

test('si el paso elegido se queda sin preguntas, el filtro lo dice', async () => {
  const respuestas = { [LISTADO]: { datos: [PREGUNTA, DEL_CV] } }
  simularApi(respuestas)
  const { unmount } = abrir()
  await userEvent.selectOptions(await screen.findByLabelText('Dónde aparece'), 'Subir tu CV')
  unmount()

  // Al volver, su única pregunta se ha borrado
  respuestas[LISTADO] = { datos: [PREGUNTA] }
  abrir()
  const donde = await screen.findByLabelText<HTMLSelectElement>('Dónde aparece')
  expect(donde.selectedOptions[0].textContent).toBe('Paso sin preguntas')
  expect(titulos()).toEqual([])
})
