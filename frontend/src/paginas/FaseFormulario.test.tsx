import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, test } from 'vitest'
import { type ClientaAfectada, type Fase, type Paso } from '../api/fases.ts'
import { simularApi } from '../pruebas/api.ts'
import { CLIENTA, FASE } from '../pruebas/datos.ts'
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
  tiempos_visibles: false,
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

const afectada = (id: number, nombre: string, cambios = {}): ClientaAfectada => ({
  id,
  nombre,
  estado_tarea: 'pendiente',
  version_anterior: false,
  ...cambios,
})
const ANA = afectada(1, 'Ana')
const BEA = afectada(2, 'Bea', { estado_tarea: 'en_curso', version_anterior: true })
const enCurso = { tarea_id: 1, nombre: 'Lee la guía', dias: 1, dias_esperados: 3, dias_retraso: null }
const LISTADO = [
  { ...CLIENTA, id: 1, avance: { ...CLIENTA.avance, pasos_en_curso: [enCurso] } },
  { ...CLIENTA, id: 2, programa: 'primaria' },
]

function simular(fase: Fase, afectadas: ClientaAfectada[] = []) {
  const respuestas: Parameters<typeof simularApi>[0] = {
    [VER]: { datos: fase },
    'GET /api/paises': { datos: [] },
    'GET /api/contenidos': { datos: [] },
    'GET /api/hitos': { datos: [] },
    'POST /api/fases/3/pasos': { estado: 201, datos: CARTA },
    'PATCH /api/pasos/1': { datos: CV },
    'DELETE /api/pasos/1': { datos: { retirado: false, conservan: [] } },
    'GET /api/pasos/1/clientas': { datos: afectadas },
    'GET /api/fases/3/clientas': { datos: afectadas },
    'GET /api/clientas': { datos: LISTADO },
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

const ventana = () => within(screen.getByRole('dialog'))
const casilla = (name: RegExp | string) => ventana().getByRole<HTMLInputElement>('checkbox', { name })
const enviado = (peticiones: { peticion: string; datos?: unknown }[], metodo: string) =>
  peticiones.filter(({ peticion }) => peticion.startsWith(metodo))

async function cambiarNombre(nombre: string) {
  await userEvent.click(await boton('Editar'))
  await userEvent.clear(screen.getByLabelText('Nombre del paso'))
  await userEvent.type(screen.getByLabelText('Nombre del paso'), nombre)
  await userEvent.click(await boton('Guardar el paso'))
}

test('al editar un paso pregunta a quién le llega, y solo envía lo que cambia', async () => {
  const { peticiones } = simular(con(CV), [ANA, BEA])
  abrir()
  await cambiarNombre('Sube el CV')

  expect(await screen.findByRole('dialog', { name: '¿Quién recibe el cambio?' })).toBeTruthy()
  expect(enviado(peticiones, 'PATCH')).toHaveLength(0)
  // Nadie marcada, y se sabe el programa, por dónde va y si sigue con una versión anterior
  expect(ventana().getByText('0 de 2 seleccionadas')).toBeTruthy()
  expect(ventana().getByRole('button', { name: 'Guardar sin aplicarlo a ninguna' })).toBeTruthy()
  expect(casilla(/Ana.*Ahora · Lee la guía.*Crèche/)).toBeTruthy()
  expect(casilla(/Bea.*versión anterior.*Primaria/)).toBeTruthy()

  await userEvent.click(casilla(/Bea/))
  expect(casilla('Marcar todas').indeterminate).toBe(true)
  await userEvent.click(ventana().getByRole('button', { name: 'Aplicar a 1 clienta' }))

  expect(enviado(peticiones, 'PATCH')[0].datos).toEqual({ nombre: 'Sube el CV', clientas: [2] })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await boton('Añadir paso')).toBeTruthy()
})

test('«Marcar todas» las marca y las desmarca, y se puede guardar sin ninguna', async () => {
  const { peticiones } = simular(con(CV), [ANA, BEA])
  abrir()
  await cambiarNombre('Sube el CV')
  await screen.findByRole('dialog')

  await userEvent.click(casilla('Marcar todas'))
  expect(ventana().getByRole('button', { name: 'Aplicar a 2 clientas' })).toBeTruthy()
  expect(ventana().queryByText(/Sin ninguna selección/)).toBeNull()
  await userEvent.click(casilla('Marcar todas'))
  expect(ventana().getByText(/solo para las nuevas asignaciones/)).toBeTruthy()

  await userEvent.click(ventana().getByRole('button', { name: 'Guardar sin aplicarlo a ninguna' }))
  expect(enviado(peticiones, 'PATCH')[0].datos).toMatchObject({ clientas: [] })
})

test('si se cancela, no se guarda nada y sigue lo escrito', async () => {
  const { peticiones } = simular(con(CV), [ANA])
  abrir()
  await cambiarNombre('Sube el CV')
  await screen.findByRole('dialog')

  await userEvent.click(ventana().getByRole('button', { name: 'Cancelar' }))

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(enviado(peticiones, 'PATCH')).toHaveLength(0)
  expect(screen.getByLabelText<HTMLInputElement>('Nombre del paso').value).toBe('Sube el CV')
  expect((await boton('Guardar el paso')).hasAttribute('disabled')).toBe(false)
})

test('si nadie tiene el paso, lo guarda sin preguntar', async () => {
  const { peticiones } = simular(con(CV))
  abrir()
  await cambiarNombre('Sube el CV')

  expect(await boton('Añadir paso')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(enviado(peticiones, 'PATCH')[0].datos).toEqual({ nombre: 'Sube el CV' })
})

test('si no se ha cambiado nada, ni pregunta ni guarda', async () => {
  const { peticiones } = simular(con(CV), [ANA])
  abrir()
  await userEvent.click(await boton('Editar'))
  await userEvent.click(await boton('Guardar el paso'))

  expect(await boton('Añadir paso')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(enviado(peticiones, 'PATCH')).toHaveLength(0)
})

test('un paso nuevo también pregunta a quién le llega', async () => {
  const { peticiones } = simular(con(CV), [afectada(1, 'Ana', { estado_tarea: null })])
  abrir()
  await userEvent.click(await boton('Añadir paso'))
  await userEvent.type(screen.getByLabelText('Nombre del paso'), CARTA.nombre)
  await userEvent.click(await boton('Añadir el paso'))

  await screen.findByRole('dialog', { name: '¿Quién recibe el paso?' })
  await userEvent.click(casilla(/Ana/))
  await userEvent.click(ventana().getByRole('button', { name: 'Dárselo a 1 clienta' }))

  expect(enviado(peticiones, 'POST')[0].datos).toMatchObject({ nombre: CARTA.nombre, clientas: [1] })
})

test('al quitar un paso no deja marcar a quien lo tiene en curso, y dice quién lo conserva', async () => {
  const { respuestas, peticiones } = simular(con({ ...CV, tareas: 3 }), [
    ANA,
    BEA,
    afectada(4, 'Cris'),
  ])
  // Cris ya había entregado un documento
  respuestas['DELETE /api/pasos/1'] = { datos: { retirado: true, conservan: ['Bea', 'Cris'] } }
  abrir()
  await userEvent.click(await boton('Quitar'))

  await screen.findByRole('dialog', { name: '¿A quién se lo quitamos?' })
  expect(casilla(/Bea.*en curso/).disabled).toBe(true)
  await userEvent.click(casilla('Marcar todas'))
  respuestas[VER] = { datos: con() }
  await userEvent.click(ventana().getByRole('button', { name: 'Quitárselo a 2 clientas' }))

  expect(enviado(peticiones, 'DELETE')[0].datos).toEqual({ clientas: [1, 4] })
  expect(await screen.findByText('Lo conservan: Cris.')).toBeTruthy()
  expect(screen.queryByText(CV.nombre)).toBeNull()
})

test('si solo lo tienen hecho, al quitarlo basta con confirmar', async () => {
  const { peticiones } = simular(con({ ...CV, tareas: 2 }))
  abrir()
  await userEvent.click(await boton('Quitar'))

  await screen.findByRole('dialog', { name: '¿Quitar el paso?' })
  expect(ventana().getByText(/Las clientas que ya lo hicieron lo conservan/)).toBeTruthy()
  await userEvent.click(ventana().getByRole('button', { name: 'Quitar el paso' }))
  expect(enviado(peticiones, 'DELETE')[0].datos).toEqual({})
})

test('si falla al guardar, la ventana sigue abierta con el motivo y lo marcado', async () => {
  const { respuestas } = simular(con(CV), [ANA])
  const detail = 'Alguna de las clientas elegidas no tiene este paso en un recorrido abierto.'
  respuestas['PATCH /api/pasos/1'] = { estado: 422, datos: { detail } }
  abrir()
  await cambiarNombre('Sube el CV')
  await screen.findByRole('dialog')
  await userEvent.click(casilla(/Ana/))
  await userEvent.click(ventana().getByRole('button', { name: 'Aplicar a 1 clienta' }))

  expect((await ventana().findByRole('alert')).textContent).toBe(
    `${detail} Cancela y vuelve a intentarlo para ver la lista al día.`,
  )
  expect(casilla(/Ana/).checked).toBe(true)
})

test('si no se sabe a quién afecta, no guarda ni quita nada', async () => {
  const { respuestas, peticiones } = simular(con(CV))
  respuestas['GET /api/pasos/1/clientas'] = { estado: 500 }
  abrir()

  await userEvent.click(await boton('Quitar'))
  expect((await screen.findByRole('alert')).textContent).toContain(
    'No se ha podido comprobar quién tiene el paso.',
  )
  await cambiarNombre('Sube el CV')
  expect(await screen.findByText(/No se ha podido guardar el paso/)).toBeTruthy()
  expect(enviado(peticiones, 'DELETE')).toHaveLength(0)
  expect(enviado(peticiones, 'PATCH')).toHaveLength(0)
})

test('si falla el listado de clientas, se puede elegir igual', async () => {
  const { respuestas } = simular(con(CV), [ANA])
  respuestas['GET /api/clientas'] = { estado: 500 }
  abrir()
  await cambiarNombre('Sube el CV')

  await screen.findByRole('dialog')
  expect(casilla('Ana')).toBeTruthy()
})

test('si le llega a alguien justo antes de guardar, no se guarda sin preguntar', async () => {
  const { respuestas } = simular(con(CV))
  const detail = 'Lo tienen 1 clienta(s): elige cuáles reciben el cambio, aunque no sea ninguna.'
  respuestas['PATCH /api/pasos/1'] = { estado: 422, datos: { detail } }
  abrir()
  await cambiarNombre('Sube el CV')
  expect((await screen.findByRole('alert')).textContent).toBe(detail)

  // Al volver a guardar ya sale en la lista
  respuestas['GET /api/pasos/1/clientas'] = { datos: [ANA] }
  await userEvent.click(await boton('Guardar el paso'))
  await screen.findByRole('dialog')
  expect(casilla(/Ana/)).toBeTruthy()
})

test('mientras comprueba a quién afecta no se puede cancelar', async () => {
  const { respuestas } = simular(con(CV))
  respuestas['GET /api/pasos/1/clientas'] = { espera: new Promise(() => {}) }
  abrir()
  await cambiarNombre('Sube el CV')
  expect((await boton('Cancelar')).hasAttribute('disabled')).toBe(true)
})

test.each([
  ['si lo conserva la otra, no se dice nada', ['Eva'], null],
  ['si lo conservan las dos, se dice', ['Eva', 'Eva'], 'Lo conservan: Eva.'],
])('con dos clientas que se llaman igual, %s', async (_, conservan, aviso) => {
  const { respuestas } = simular(con(CV), [afectada(1, 'Eva'), afectada(2, 'Eva')])
  respuestas['DELETE /api/pasos/1'] = { datos: { retirado: true, conservan } }
  abrir()
  await userEvent.click(await boton('Quitar'))
  await screen.findByRole('dialog')
  await userEvent.click(ventana().getAllByRole('checkbox', { name: /Eva/ })[0])
  await userEvent.click(ventana().getByRole('button', { name: 'Quitárselo a 1 clienta' }))

  expect(await boton('Añadir paso')).toBeTruthy()
  if (aviso) expect(screen.getByText(aviso)).toBeTruthy()
  else expect(screen.queryByText(/Lo conservan/)).toBeNull()
})

test('si no se puede cambiar el tipo, lo dice sin hacer elegir clientas', async () => {
  const { respuestas } = simular(con({ ...CV, tareas: 1 }), [ANA])
  const detail = 'No se puede cambiar desde o hacia subir un paso con tareas asignadas.'
  respuestas['PATCH /api/pasos/1'] = { estado: 409, datos: { detail } }
  abrir()
  await userEvent.click(await boton('Editar'))
  await userEvent.selectOptions(screen.getByLabelText('Qué hace la clienta'), 'subir')
  await userEvent.click(await boton('Guardar el paso'))

  expect((await screen.findByRole('alert')).textContent).toBe(detail)
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('los pasos se numeran seguidos aunque falte uno que alguien conserva', async () => {
  simular(con(CV, { ...CARTA, orden: 4 }))
  abrir()
  const filas = await screen.findAllByRole('listitem')
  expect(filas.map((fila) => fila.textContent?.[0])).toEqual(['1', '2'])
})

const TIEMPOS = /La profe ve los tiempos de este paso/

test('un paso nuevo no enseña los tiempos a la profe, salvo que se marque', async () => {
  const { peticiones } = simular(con(CV))
  abrir()
  await userEvent.click(await boton('Añadir paso'))
  await userEvent.type(screen.getByLabelText('Nombre del paso'), CARTA.nombre)
  expect(screen.getByLabelText<HTMLInputElement>(TIEMPOS).checked).toBe(false)
  await userEvent.click(screen.getByLabelText(TIEMPOS))
  await userEvent.click(await boton('Añadir el paso'))

  expect(await boton('Añadir paso')).toBeTruthy()
  expect(enviado(peticiones, 'POST')[0].datos).toMatchObject({ tiempos_visibles: true })
})

test('la lista dice qué pasos enseñan los tiempos y se puede quitar', async () => {
  const { peticiones } = simular(con({ ...CV, tiempos_visibles: true }))
  abrir()
  expect(await screen.findByText(/La profe ve los tiempos$/)).toBeTruthy()
  await userEvent.click(await boton('Editar'))
  await userEvent.click(screen.getByLabelText(TIEMPOS))
  await userEvent.click(await boton('Guardar el paso'))

  expect(await boton('Añadir paso')).toBeTruthy()
  expect(enviado(peticiones, 'PATCH')[0].datos).toEqual({ tiempos_visibles: false })
})
