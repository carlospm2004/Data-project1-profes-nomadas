import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { type PreguntaDeClienta } from '../../api/preguntas.ts'
import App from '../../App.tsx'
import { simularApi } from '../../pruebas/api.ts'
import { RECORRIDO } from '../../pruebas/datos.ts'
import { PROFE_ID } from '../../zonas/usuarios.ts'

const VER_RECORRIDO = `GET /api/clientas/${PROFE_ID}/recorrido?vista=profe`
const VER_PREGUNTAS = `GET /api/clientas/${PROFE_ID}/preguntas`
const VER_CONTACTO = 'GET /api/contacto'

const DURACION: PreguntaDeClienta = {
  id: 1,
  pregunta: '¿Cuánto dura el proceso?',
  respuesta: 'En crèche suele ser más corto.',
  paso: null,
}
const FORMATO: PreguntaDeClienta = {
  id: 2,
  pregunta: '¿En qué formato lo subo?',
  respuesta: 'En PDF, usando la plantilla.',
  paso: 'Subir tu CV',
}

async function abrir(respuestas: Parameters<typeof simularApi>[0] = {}) {
  simularApi({
    [VER_RECORRIDO]: { datos: RECORRIDO },
    [VER_PREGUNTAS]: { datos: [DURACION, FORMATO] },
    [VER_CONTACTO]: { datos: { whatsapp: '34600000000' } },
    ...respuestas,
  })
  render(
    <MemoryRouter initialEntries={['/profe/dudas']}>
      <App />
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Dudas' })
}

const visibles = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)

test('enseña las preguntas en el orden de la API y de qué paso es cada una', async () => {
  await abrir()
  await screen.findByText(DURACION.pregunta)

  expect(visibles()).toEqual([DURACION.pregunta, FORMATO.pregunta])
  expect(screen.getByText(FORMATO.pregunta).closest('summary')!.textContent).toContain('Subir tu CV')
  expect(screen.getByText(DURACION.pregunta).closest('summary')!.textContent).toBe(DURACION.pregunta)
})

test('las respuestas empiezan cerradas y se abren al pulsar la pregunta', async () => {
  await abrir()
  const pregunta = await screen.findByText(DURACION.pregunta)
  const desplegable = pregunta.closest('details')!
  expect(desplegable.open).toBe(false)

  await userEvent.click(pregunta)

  expect(desplegable.open).toBe(true)
  expect(desplegable.textContent).toContain(DURACION.respuesta)
})

test.each([
  ['la pregunta', 'cuanto dura', DURACION.pregunta],
  ['la respuesta, sin tildes ni mayúsculas', 'CRECHE', DURACION.pregunta],
  ['el nombre del paso', ' cv ', FORMATO.pregunta],
])('busca en %s', async (_, texto, esperada) => {
  await abrir()
  await userEvent.type(await screen.findByLabelText('Buscar'), texto)

  expect(visibles()).toEqual([esperada])
  expect(screen.getByRole('status').textContent).toBe('1 pregunta')
})

test('si ninguna coincide, lo dice, y al borrar la búsqueda vuelven todas', async () => {
  await abrir()
  const buscar = await screen.findByLabelText('Buscar')
  await userEvent.type(buscar, 'piso')

  expect(screen.getByText(/ninguna pregunta con esas palabras/)).toBeTruthy()
  expect(visibles()).toEqual([])

  await userEvent.clear(buscar)
  expect(visibles()).toHaveLength(2)
})

test('el botón abre el chat del equipo en otra pestaña', async () => {
  await abrir()
  const enlace = await screen.findByRole('link', { name: 'Escribir por WhatsApp' })

  expect(enlace.getAttribute('href')).toBe('https://wa.me/34600000000')
  expect(enlace.getAttribute('target')).toBe('_blank')
})

test('sin número, el botón sale desactivado y explica por qué', async () => {
  await abrir({ [VER_CONTACTO]: { datos: { whatsapp: null } } })
  const boton = await screen.findByRole<HTMLButtonElement>('button', {
    name: 'Escribir por WhatsApp',
    description: /Pronto podrás escribirnos desde aquí/,
  })

  expect(boton.disabled).toBe(true)
  expect(screen.queryByRole('link', { name: 'Escribir por WhatsApp' })).toBeNull()
})

test('sin preguntas, lo dice y deja escribir al equipo', async () => {
  await abrir({ [VER_PREGUNTAS]: { datos: [] } })

  expect(await screen.findByText('Todavía no hay preguntas frecuentes.')).toBeTruthy()
  expect(screen.queryByLabelText('Buscar')).toBeNull()
  expect(await screen.findByRole('link', { name: 'Escribir por WhatsApp' })).toBeTruthy()
})

test('mientras cargan, lo dice', async () => {
  let llegar = () => {}
  const espera = new Promise<void>((resolver) => (llegar = resolver))
  await abrir({ [VER_PREGUNTAS]: { datos: [DURACION], espera } })
  expect(screen.getByText('Cargando preguntas…')).toBeTruthy()

  llegar()
  expect(await screen.findByText(DURACION.pregunta)).toBeTruthy()
  expect(screen.queryByText('Cargando preguntas…')).toBeNull()
})

test('mientras carga el contacto, lo dice', async () => {
  let llegar = () => {}
  const espera = new Promise<void>((resolver) => (llegar = resolver))
  await abrir({ [VER_CONTACTO]: { datos: { whatsapp: null }, espera } })
  expect(screen.getByText('Cargando el contacto…')).toBeTruthy()

  llegar()
  expect(await screen.findByRole('button', { name: 'Escribir por WhatsApp' })).toBeTruthy()
})

test('si las preguntas no cargan, lo dice y deja escribir al equipo', async () => {
  await abrir({ [VER_PREGUNTAS]: { estado: 500 } })

  expect((await screen.findByRole('alert')).textContent).toContain('cargar las preguntas')
  expect(await screen.findByRole('link', { name: 'Escribir por WhatsApp' })).toBeTruthy()
})

test('si el contacto no carga, lo dice y las preguntas se siguen viendo', async () => {
  await abrir({ [VER_CONTACTO]: { estado: 500 } })

  expect((await screen.findByRole('alert')).textContent).toContain('cargar el contacto')
  expect(await screen.findByText(DURACION.pregunta)).toBeTruthy()
})
