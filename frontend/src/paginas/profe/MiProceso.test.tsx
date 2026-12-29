import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { type Recorrido, type Tarea } from '../../api/clientas.ts'
import App from '../../App.tsx'
import { simularApi } from '../../pruebas/api.ts'
import { RECORRIDO, tarea } from '../../pruebas/datos.ts'
import { PROFE_ID } from '../../zonas/usuarios.ts'

const VER_RECORRIDO = `GET /api/clientas/${PROFE_ID}/recorrido`

function abrir(fases: Recorrido['fases']) {
  simularApi({ [VER_RECORRIDO]: { datos: { ...RECORRIDO, fases } } })
  render(
    <MemoryRouter initialEntries={['/profe/proceso']}>
      <App />
    </MemoryRouter>,
  )
}

/** La fila de un paso, por su nombre. */
const paso = async (nombre: string) => within((await screen.findByText(nombre)).closest('li')!)

test('mientras carga lo dice, y después enseña cuántos pasos lleva y abre la fase actual', async () => {
  abrir(RECORRIDO.fases)

  expect(screen.getByRole('status').textContent).toBe('Cargando tu recorrido…')
  expect(await screen.findByRole('heading', { name: 'Mi proceso' })).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByText('2 de 4 pasos hechos')).toBeTruthy()
  const abiertas = screen.getAllByRole('group').filter((fase) => fase.hasAttribute('open'))
  expect(abiertas).toHaveLength(1)
  expect(within(abiertas[0]).getByRole('heading', { name: 'CV y carta' })).toBeTruthy()
})

test('cada paso dice de quién depende y qué hay que completar antes', async () => {
  const revision = { ...tarea('pendiente', 2), depende_de: 'equipo' as const, bloqueante: true }
  const entrevista = {
    ...tarea('pendiente', 3),
    depende_de: 'externo' as const,
    bloqueada_por: { nombre: 'Tarea 2', fase: 'CV y carta' },
  }
  const tareas = [tarea('en_curso', 1), revision, entrevista]
  abrir([{ id: 1, nombre: 'CV y carta', orden: 1, tareas }])

  expect((await paso('Tarea 1')).getByText('Te toca a ti')).toBeTruthy()
  expect((await paso('Tarea 2')).getByText('Lo hacemos nosotras')).toBeTruthy()
  expect((await paso('Tarea 2')).getByText('Imprescindible')).toBeTruthy()
  expect((await paso('Tarea 3')).getByText('Depende de un tercero')).toBeTruthy()
  expect((await paso('Tarea 3')).getByText('Antes hay que completar «Tarea 2»')).toBeTruthy()
  expect(screen.getAllByText('Imprescindible')).toHaveLength(1)
})

test('un documento entregado sale pendiente de revisar hasta que se acepta o se rechaza', async () => {
  const entregado = (id: number, documento: Tarea['documento'], estado: Tarea['estado']) => ({
    ...tarea(estado, id),
    documento,
  })
  const tareas = [
    entregado(1, 'pendiente', 'en_curso'),
    entregado(2, 'rechazado', 'pendiente'),
    entregado(3, 'aceptado', 'hecha'),
  ]
  abrir([{ id: 1, nombre: 'CV y carta', orden: 1, tareas }])

  expect((await paso('Tarea 1')).getByText('Pendiente de revisar')).toBeTruthy()
  expect((await paso('Tarea 2')).getByText('Te toca a ti')).toBeTruthy()
  expect((await paso('Tarea 3')).getByText('Hecho')).toBeTruthy()
})

test('un paso hecho ya no es imprescindible y uno omitido no cuenta', async () => {
  const tareas = [{ ...tarea('hecha', 1), bloqueante: true }, tarea('omitida', 2), tarea('en_curso', 3)]
  abrir([{ id: 1, nombre: 'CV y carta', orden: 1, tareas }])

  expect((await paso('Tarea 1')).getByText('Hecho')).toBeTruthy()
  expect((await paso('Tarea 2')).getByText('No tienes que hacerlo')).toBeTruthy()
  expect(screen.queryByText('Imprescindible')).toBeNull()
  expect(screen.getByText('1 de 2 pasos hechos')).toBeTruthy()
})

test('no enseña tiempos', async () => {
  const enCurso = { ...tarea('en_curso', 1), fecha_inicio: '2026-09-05', dias_en_curso: 3 }
  abrir([{ id: 1, nombre: 'CV y carta', orden: 1, tareas: [enCurso] }])

  expect((await paso('Tarea 1')).queryByText(/días|2026/)).toBeNull()
})

test('las fases paralelas salen las dos abiertas y dicen con cuál van a la vez', async () => {
  abrir([
    { id: 1, nombre: 'Oferta', orden: 1, tareas: [tarea('en_curso', 1)] },
    { id: 2, nombre: 'Mudanza', orden: 1, tareas: [tarea('en_curso', 2)] },
  ])

  expect(await screen.findByText('A la vez que «Mudanza»')).toBeTruthy()
  expect(screen.getByText('A la vez que «Oferta»')).toBeTruthy()
  expect(screen.getAllByText('Ahora')).toHaveLength(2)
  expect(screen.getAllByRole('group').every((fase) => fase.hasAttribute('open'))).toBe(true)
  expect(screen.getByText(/«Oferta» y «Mudanza»/)).toBeTruthy() // la tarjeta de arriba
})

test('sin recorrido, sale un mensaje', async () => {
  abrir([])

  expect(await screen.findByText('Cuando esté listo, aquí verás todos tus pasos.')).toBeTruthy()
  expect(screen.queryByText(/pasos hechos/)).toBeNull()
})
