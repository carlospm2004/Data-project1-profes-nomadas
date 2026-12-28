import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, test } from 'vitest'
import { type Progreso, type Recorrido, type Tarea } from '../api/clientas.ts'
import { hoy } from '../formato.ts'
import { simularApi } from '../pruebas/api.ts'
import { PROGRESO, RECORRIDO, tarea } from '../pruebas/datos.ts'
import RecorridoClienta from './RecorridoClienta.tsx'

const VER_RECORRIDO = 'GET /api/clientas/7/recorrido'
const VER_PROGRESO = 'GET /api/clientas/7/progreso'
const HECHO = { datos: { posteriores_afectadas: [] } }

type Opciones = {
  tareas?: Tarea[] // en una sola fase; si no, las de RECORRIDO
  recorrido?: Partial<Recorrido>
  progreso?: Partial<Progreso>
  respuestas?: Parameters<typeof simularApi>[0]
}

const recorridoCon = (tareas: Tarea[]) => ({
  ...RECORRIDO,
  fases: [{ id: 1, nombre: 'CV y carta', orden: 1, tareas }],
})

function abrir({ tareas, recorrido, progreso, respuestas }: Opciones = {}) {
  const api: Parameters<typeof simularApi>[0] = {
    [VER_RECORRIDO]: { datos: { ...(tareas ? recorridoCon(tareas) : RECORRIDO), ...recorrido } },
    [VER_PROGRESO]: { datos: { ...PROGRESO, ...progreso } },
    ...respuestas,
  }
  const peticiones = simularApi(api)
  render(
    <MemoryRouter initialEntries={['/clientas/7/recorrido']}>
      <Routes>
        <Route path="/clientas/:id/recorrido" element={<RecorridoClienta />} />
      </Routes>
    </MemoryRouter>,
  )
  return {
    api, // se puede cambiar una respuesta a mitad del test
    enviadas: () => peticiones.filter(({ peticion }) => peticion.startsWith('PATCH')),
    vecesPedido: () => peticiones.filter(({ peticion }) => peticion === VER_RECORRIDO).length,
  }
}

const pulsar = async (name: string) =>
  userEvent.click(await screen.findByRole('button', { name }))
const aceptar = (name: string) =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }))
const ponerDia = (dia: string) =>
  fireEvent.change(screen.getByLabelText('¿Qué día fue?'), { target: { value: dia } })
const enCurso = (id: number): Tarea => ({ ...tarea('en_curso', id), fecha_inicio: '2026-09-05' })
const hecha = (id: number): Tarea => ({
  ...tarea('hecha', id),
  fecha_inicio: '2026-09-01',
  fecha_fin: '2026-09-05',
})

test('una tarea omitida no enseña la fecha en que empezó', async () => {
  const omitida = { ...tarea('omitida', 1), fecha_inicio: '2026-09-01' }
  abrir({ tareas: [omitida, { ...enCurso(2), dias_en_curso: 3 }] })

  expect(await screen.findByText('Omitido')).toBeTruthy()
  expect(screen.getByText('En curso · La profe · 3 días · Desde el 05/09/2026')).toBeTruthy()
})

test('el paso con retraso dice los días previstos y cuántos se ha pasado', async () => {
  abrir({ tareas: [{ ...enCurso(3), depende_de: 'externo', dias_en_curso: 60 }] })

  expect(await screen.findByText(/Un tercero · 60 días de 30 previstos/)).toBeTruthy()
  expect(screen.getByText('30 días de retraso')).toBeTruthy()
})

test('marcar un paso como hecho sin tocar la fecha no la envía, y vuelve a pedir el recorrido', async () => {
  const { enviadas, vecesPedido } = abrir({ respuestas: { 'PATCH /api/tareas/3': HECHO } })

  await pulsar('Marcar como hecho: Tarea 3')
  expect(screen.getByLabelText<HTMLInputElement>('¿Qué día fue?').value).toBe(hoy())
  await aceptar('Marcar como hecho')

  expect(enviadas()).toEqual([{ peticion: 'PATCH /api/tareas/3', datos: { estado: 'hecha' } }])
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(vecesPedido()).toBe(2)
})

test('se puede marcar con la fecha de otro día', async () => {
  const { enviadas } = abrir({
    tareas: [enCurso(3)],
    respuestas: { 'PATCH /api/tareas/3': HECHO },
  })

  await pulsar('Marcar como hecho: Tarea 3')
  ponerDia('2026-09-10')
  await aceptar('Marcar como hecho')

  expect(enviadas()[0].datos).toEqual({ estado: 'hecha', fecha: '2026-09-10' })
})

test('al omitir el paso actual se pregunta el día; uno pendiente se omite sin fecha', async () => {
  const { enviadas } = abrir({
    tareas: [enCurso(3), tarea('pendiente', 4)],
    respuestas: { 'PATCH /api/tareas/3': HECHO, 'PATCH /api/tareas/4': HECHO },
  })

  await pulsar('Omitir: Tarea 3')
  ponerDia('2026-09-10')
  await aceptar('Omitir')
  await pulsar('Omitir: Tarea 4')
  expect(screen.queryByLabelText('¿Qué día fue?')).toBeNull()
  await aceptar('Omitir')

  expect(enviadas().map((e) => e.datos)).toEqual([
    { estado: 'omitida', fecha: '2026-09-10' },
    { estado: 'omitida' },
  ])
})

test('corregir la fecha parte de la que tenía y se envía aunque sea hoy', async () => {
  const { enviadas } = abrir({
    tareas: [hecha(1)],
    respuestas: { 'PATCH /api/tareas/1': HECHO },
  })

  await pulsar('Corregir la fecha: Tarea 1')
  expect(screen.getByLabelText<HTMLInputElement>('¿Qué día fue?').value).toBe('2026-09-05')
  ponerDia(hoy())
  await aceptar('Guardar la fecha')

  expect(enviadas()[0].datos).toEqual({ estado: 'hecha', fecha: hoy() })
})

test('si la API rechaza la fecha, la ventana sigue abierta con el motivo', async () => {
  abrir({
    respuestas: { 'PATCH /api/tareas/3': { estado: 422, datos: { detail: 'Es anterior al inicio.' } } },
  })

  await pulsar('Marcar como hecho: Tarea 3')
  await aceptar('Marcar como hecho')

  expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe(
    'Es anterior al inicio.',
  )
})

test('si no se puede deshacer, dice por qué junto al paso', async () => {
  abrir({
    tareas: [hecha(1)],
    respuestas: {
      'PATCH /api/tareas/1': { estado: 409, datos: { detail: 'Tiene un documento aceptado.' } },
    },
  })

  await pulsar('Deshacer: Tarea 1')
  await aceptar('Deshacer')

  expect((await screen.findByRole('alert')).textContent).toBe('Tiene un documento aceptado.')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('un paso bloqueado dice qué falta y no se puede marcar', async () => {
  abrir({
    tareas: [{ ...tarea('pendiente', 4), bloqueada_por: { nombre: 'Subir tu CV', fase: 'CV y carta' } }],
  })

  expect(
    await screen.findByText('Antes hay que completar «Subir tu CV», de la fase «CV y carta»'),
  ).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Marcar/ })).toBeNull()
})

test('un paso de subir no se marca a mano, pero se puede omitir', async () => {
  abrir({ tareas: [{ ...enCurso(3), tipo: 'subir' }] })

  expect(await screen.findByText('Se completa al aceptar su documento')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Marcar/ })).toBeNull()
  expect(screen.getByRole('button', { name: 'Omitir: Tarea 3' })).toBeTruthy()
})

test('al deshacer un paso de subir avisa de que no se podrá volver a marcar a mano', async () => {
  abrir({ tareas: [{ ...hecha(1), tipo: 'subir' }] })

  await pulsar('Deshacer: Tarea 1')

  expect(screen.getByRole('dialog').textContent).toContain('habrá que aceptar un documento')
})

test('si otra persona ya lo ha cambiado, dice por qué y enseña cómo está ahora', async () => {
  const { api } = abrir({
    tareas: [enCurso(3)],
    respuestas: { 'PATCH /api/tareas/3': { estado: 409, datos: { detail: 'La tarea ya está omitida.' } } },
  })

  await pulsar('Omitir: Tarea 3')
  api[VER_RECORRIDO] = { datos: recorridoCon([tarea('omitida', 3)]) }
  await aceptar('Omitir')

  expect((await screen.findByRole('alert')).textContent).toBe('La tarea ya está omitida.')
  await aceptar('Cancelar')
  expect(await screen.findByText('Omitido')).toBeTruthy()
})

test('al deshacer uno imprescindible avisa de los posteriores, hasta que dejan de estar hechos', async () => {
  const { api, enviadas } = abrir({
    tareas: [hecha(1), hecha(2)],
    respuestas: {
      'PATCH /api/tareas/1': { datos: { posteriores_afectadas: [{ id: 2, nombre: 'Tarea 2' }] } },
      'PATCH /api/tareas/2': HECHO,
    },
  })
  await pulsar('Deshacer: Tarea 1')
  api[VER_RECORRIDO] = { datos: recorridoCon([enCurso(1), hecha(2)]) }
  await aceptar('Deshacer')
  expect((await screen.findByRole('status')).textContent).toContain('«Tarea 2»')
  expect(enviadas()[0].datos).toEqual({ estado: 'pendiente' })

  await pulsar('Deshacer: Tarea 2')
  api[VER_RECORRIDO] = { datos: recorridoCon([enCurso(1), tarea('pendiente', 2)]) }
  await aceptar('Deshacer')

  await screen.findByRole('button', { name: 'Omitir: Tarea 2' })
  expect(screen.queryByRole('status')).toBeNull()
})

test('la ventana no se cierra hasta que se ve el recorrido actualizado', async () => {
  const { api } = abrir({ tareas: [hecha(1)], respuestas: { 'PATCH /api/tareas/1': HECHO } })

  await pulsar('Deshacer: Tarea 1')
  let llegar = () => {}
  api[VER_RECORRIDO] = {
    datos: recorridoCon([enCurso(1)]),
    espera: new Promise<void>((listo) => { llegar = listo }),
  }
  await aceptar('Deshacer')

  expect(screen.getByRole('dialog')).toBeTruthy()
  llegar()
  expect(await screen.findByRole('button', { name: 'Marcar como hecho: Tarea 1' })).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('un recorrido cerrado no se puede cambiar', async () => {
  abrir({
    recorrido: { fecha_fin: '2026-10-01' },
    progreso: { estado: 'baja', pasos_en_curso: [], ritmo: null },
  })

  expect(await screen.findByText(/Cerrado el 01\/10\/2026/)).toBeTruthy()
  expect(screen.queryAllByRole('button')).toHaveLength(0)
  expect(screen.queryByText('Ritmo general')).toBeNull()
})

test('si el cambio se guarda pero no se puede recargar, no deja repetirlo hasta actualizar', async () => {
  const { api } = abrir({ respuestas: { 'PATCH /api/tareas/3': HECHO } })

  await pulsar('Marcar como hecho: Tarea 3')
  const buena = api[VER_PROGRESO]
  api[VER_PROGRESO] = { estado: 500 }
  await aceptar('Marcar como hecho')

  expect((await screen.findByRole('alert')).textContent).toContain('Tu cambio está guardado')
  expect(screen.queryByRole('button', { name: /Marcar/ })).toBeNull()

  api[VER_PROGRESO] = buena
  await pulsar('Actualizar')
  expect(await screen.findByRole('button', { name: 'Marcar como hecho: Tarea 3' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('el ritmo compara sus días con lo habitual', async () => {
  abrir()

  expect(await screen.findByText('Necesita un empujón')).toBeTruthy()
  expect(screen.getByText('74 días')).toBeTruthy()
  expect(screen.getByText(/«Primer contacto» a «Primera entrevista» es entre 14 y 40 días/)).toBeTruthy()
})

test('sin datos de otras profes, el ritmo lo explica en vez de comparar', async () => {
  const tramo = { ...PROGRESO.ritmo!.tramo!, normal: null }
  abrir({ progreso: { ritmo: { resultado: 'sin-datos', tramo } } })

  expect(await screen.findByText('Sin datos todavía')).toBeTruthy()
  expect(screen.getByText(/Lleva 74 días desde «Primer contacto»/)).toBeTruthy()
})

test('mientras carga lo dice, y si no tiene recorrido también', async () => {
  abrir({ recorrido: { fases: [], perfil: null } })

  expect(screen.getByRole('status').textContent).toBe('Cargando recorrido…')
  expect(await screen.findByText('Esta clienta todavía no tiene recorrido.')).toBeTruthy()
})

test.each([
  [404, 'No se encontró la clienta.'],
  [500, 'No se ha podido cargar el recorrido. Vuelve a intentarlo recargando la página.'],
])('si la carga falla con un %i, lo dice', async (estado, texto) => {
  abrir({ respuestas: { [VER_RECORRIDO]: { estado, datos: { detail: 'No se encontró la clienta.' } } } })

  expect((await screen.findByRole('alert')).textContent).toBe(texto)
})
