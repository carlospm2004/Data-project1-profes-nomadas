import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { type Recorrido, type Tarea } from '../../api/clientas.ts'
import { type Documento } from '../../api/documentos.ts'
import App from '../../App.tsx'
import { simularApi } from '../../pruebas/api.ts'
import { RECORRIDO, tarea } from '../../pruebas/datos.ts'
import { PROFE_ID } from '../../zonas/usuarios.ts'

const VER_RECORRIDO = `GET /api/clientas/${PROFE_ID}/recorrido?vista=profe`
const VER = 'GET /api/tareas/1/documentos'
const ENVIAR = 'POST /api/tareas/1/documentos'
const CV = new File(['contenido'], 'cv.pdf', { type: 'application/pdf' })
const BLOQUEADA = { nombre: 'Otro', fase: 'Inicio' }

afterEach(() => vi.restoreAllMocks())

const paso = (datos: Partial<Tarea> = {}, id = 1): Tarea => ({
  ...tarea('en_curso', id),
  tipo: 'subir',
  ...datos,
})
const con = (tareas: Tarea[], datos: Partial<Recorrido> = {}): Recorrido => ({
  ...RECORRIDO,
  ...datos,
  fases: [{ id: 1, nombre: 'CV y carta', orden: 1, tareas }],
})
const entrega = (datos: Partial<Documento> = {}): Documento => ({
  id: 7,
  nombre_original: 'enviado.pdf',
  subido_en: '2026-12-20T12:00:00Z',
  estado: 'pendiente',
  comentario_revision: null,
  ...datos,
})
const RECHAZADA = entrega({ id: 6, estado: 'rechazado', comentario_revision: 'Falta la firma.' })

type Respuestas = Parameters<typeof simularApi>[0]

/** Abre la pantalla con esas respuestas, que se pueden cambiar después. */
function abrir(respuestas: Respuestas, ruta = '/profe/papeles') {
  const todas: Respuestas = {
    [VER_RECORRIDO]: { datos: con([paso()]) },
    [VER]: { datos: [] },
    ...respuestas,
  }
  const peticiones = simularApi(todas)
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <App />
    </MemoryRouter>,
  )
  return { peticiones, respuestas: todas }
}

const elegir = async (fichero = CV) =>
  userEvent.upload(await screen.findByLabelText('Fichero para «Tarea 1»'), fichero, {
    applyAccept: false,
  })
const pulsarEnviar = () => userEvent.click(screen.getByRole('button', { name: 'Enviar' }))
const enviadas = (peticiones: { peticion: string }[]) =>
  peticiones.filter(({ peticion }) => peticion === ENVIAR)

test('enseña solo los pasos de entregar un documento, con su fase', async () => {
  const tareas = [paso(), tarea('en_curso', 2), paso({ estado: 'omitida' }, 3), paso({}, 4)]
  abrir({
    [VER_RECORRIDO]: { datos: con(tareas) },
    'GET /api/tareas/4/documentos': { datos: [entrega({ estado: 'aceptado' })] },
  })

  const primero = (await screen.findByRole('heading', { name: 'Tarea 1' })).closest('section')!
  expect(within(primero).getByText('CV y carta')).toBeTruthy()
  expect(within(primero).getByText('Te toca a ti')).toBeTruthy()
  const cuarto = screen.getByRole('heading', { name: 'Tarea 4' }).closest('section')!
  expect(within(cuarto).getByText('Aceptado')).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Tarea 2' })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Tarea 3' })).toBeNull()
})

test('enseña cuál va a enviar y, al enviarlo, queda pendiente de revisar', async () => {
  const { peticiones } = abrir({ [ENVIAR]: { estado: 201, datos: entrega() } })

  await elegir()
  expect(screen.getByText('cv.pdf')).toBeTruthy()
  expect(screen.getByText(/no podrás cambiarlo/)).toBeTruthy()
  expect(enviadas(peticiones)).toHaveLength(0)

  await pulsarEnviar()
  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'enviado.pdf' })).toBeTruthy()
  expect(screen.getByText(/20\/12\/2026/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Subir/ })).toBeNull()
  expect(enviadas(peticiones)).toEqual([{ peticion: ENVIAR, datos: { fichero: CV } }])
})

test('al enviarlo, las demás pantallas también lo saben', async () => {
  const { respuestas } = abrir({ [ENVIAR]: { estado: 201, datos: entrega() } })

  await elegir()
  respuestas[VER_RECORRIDO] = { datos: con([paso({ documento: 'pendiente' })]) }
  await pulsarEnviar()
  await screen.findByText('Pendiente de revisar')
  await userEvent.click(screen.getByRole('link', { name: 'Proceso' }))

  expect(screen.getByRole('heading', { name: 'Mi proceso' })).toBeTruthy()
  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
  expect(screen.queryByText('Te toca a ti')).toBeNull()
})

test('antes de enviarlo puede elegir otro', async () => {
  const { peticiones } = abrir({ [ENVIAR]: { estado: 201, datos: entrega() } })
  const otro = new File(['otro'], 'otro.docx')

  await elegir()
  await elegir(otro)
  expect(screen.queryByText('cv.pdf')).toBeNull()
  await pulsarEnviar()

  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
  expect(enviadas(peticiones)).toEqual([{ peticion: ENVIAR, datos: { fichero: otro } }])
})

test('mientras se envía no se puede enviar dos veces', async () => {
  let responder = () => {}
  const espera = new Promise<void>((resolver) => (responder = resolver))
  abrir({ [ENVIAR]: { estado: 201, datos: entrega(), espera } })

  await elegir()
  await pulsarEnviar()

  expect(screen.getByRole('button', { name: 'Enviando…' })).toHaveProperty('disabled', true)
  expect(screen.getByRole('button', { name: 'Elegir otro' })).toHaveProperty('disabled', true)
  await act(async () => responder())
  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
})

test('si se lo rechazan, ve el motivo y puede volver a subirlo', async () => {
  // Cuenta la última entrega, no la primera
  const antigua = entrega({ id: 5, estado: 'rechazado', comentario_revision: 'Motivo antiguo' })
  abrir({
    [VER]: { datos: [antigua, RECHAZADA] },
    [ENVIAR]: { estado: 201, datos: entrega() },
  })

  expect(await screen.findByText('Hay que corregirlo')).toBeTruthy()
  expect(screen.getByText('Falta la firma.')).toBeTruthy()
  expect(screen.queryByText('Motivo antiguo')).toBeNull()
  expect(screen.getByRole('button', { name: 'Subir el corregido' })).toBeTruthy()

  await elegir()
  await pulsarEnviar()
  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
  expect(screen.queryByText('Hay que corregirlo')).toBeNull()
})

test('un documento que toca más adelante se puede adelantar', async () => {
  abrir({ [VER_RECORRIDO]: { datos: con([paso({ estado: 'pendiente' })]) } })

  expect(await screen.findByText('Más adelante')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Subir ya' })).toBeTruthy()
})

const CERRADO = { fecha_fin: '2026-12-01' }
test.each<[string, Recorrido, Documento[], RegExp]>([
  [
    'está bloqueado',
    con([paso({ estado: 'pendiente', bloqueada_por: BLOQUEADA })]),
    [],
    /Antes hay que completar «Otro», de la fase «Inicio»/,
  ],
  [
    'se rechazó y ahora está bloqueado',
    con([paso({ bloqueada_por: BLOQUEADA })]),
    [RECHAZADA],
    /Antes hay que completar «Otro»/,
  ],
  ['está aceptado', con([paso({ estado: 'hecha' })]), [entrega({ estado: 'aceptado' })], /Aceptado/],
  ['está hecho sin documento', con([paso({ estado: 'hecha' })]), [], /^Hecho$/],
  ['el recorrido está cerrado', con([paso()], CERRADO), [], /ya está cerrado/],
  ['se cerró con uno rechazado', con([paso()], CERRADO), [RECHAZADA], /ya está cerrado/],
  ['se cerró con uno sin revisar', con([paso()], CERRADO), [entrega()], /ya está cerrado/],
])('no se puede subir si %s, y lo dice', async (_, recorrido, entregas, motivo) => {
  abrir({ [VER_RECORRIDO]: { datos: recorrido }, [VER]: { datos: entregas } })

  expect(await screen.findByText(motivo)).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Subir/ })).toBeNull()
  // Con el recorrido cerrado ya no se le pide que corrija ni se va a revisar
  if (recorrido.fecha_fin) {
    expect(screen.queryByText(/Hay que corregirlo|Pendiente de revisar/)).toBeNull()
  }
})

test('si se envía pero no se actualiza el recorrido, no lo da por perdido', async () => {
  const { respuestas } = abrir({ [ENVIAR]: { estado: 201, datos: entrega() } })

  await elegir()
  respuestas[VER_RECORRIDO] = { estado: 500 }
  await pulsarEnviar()

  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
  expect((await screen.findByRole('alert')).textContent).toContain('Tu cambio está guardado')
  expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull()
})

test('uno demasiado grande no se envía', async () => {
  const { peticiones } = abrir({})
  const grande = new File(['x'], 'foto.jpg')
  Object.defineProperty(grande, 'size', { value: 33 * 1024 * 1024 })

  await elegir(grande)

  expect(screen.getByRole('alert').textContent).toContain('«foto.jpg» supera el máximo de 32 MB')
  expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull()
  expect(enviadas(peticiones)).toHaveLength(0)
})

test.each([
  [415, 'Formato no permitido.', 'Formato no permitido.'],
  [500, 'Fallo interno', 'No hemos podido enviar tu documento. Vuelve a intentarlo en un momento.'],
])('si la API responde %i, lo dice y conserva el fichero', async (estado, detail, mensaje) => {
  abrir({ [ENVIAR]: { estado, datos: { detail } } })

  await elegir()
  await pulsarEnviar()

  expect((await screen.findByRole('alert')).textContent).toBe(mensaje)
  expect(screen.getByText('cv.pdf')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Enviar' })).toBeTruthy()
})

test('si llegó aunque fallara la respuesta, no pide enviarlo otra vez', async () => {
  const { respuestas } = abrir({ [ENVIAR]: { estado: 502 } })

  await elegir()
  respuestas[VER] = { datos: [entrega()] }
  await pulsarEnviar()

  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('si ya había enviado otro desde otro sitio, dice que este no ha llegado', async () => {
  const detail = 'La tarea ya tiene un documento pendiente de revisión.'
  const { respuestas } = abrir({ [ENVIAR]: { estado: 409, datos: { detail } } })

  await elegir()
  respuestas[VER] = { datos: [entrega()] }
  await pulsarEnviar()

  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toBe(detail)
  expect(screen.queryByText('cv.pdf')).toBeNull()
})

test('abre lo que envió', async () => {
  const pestana = { location: { href: '' }, close: vi.fn() }
  vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window)
  abrir({ [VER]: { datos: [entrega()] }, 'HEAD /api/documentos/7/fichero': {} })

  await userEvent.click(await screen.findByRole('button', { name: 'enviado.pdf' }))

  await vi.waitFor(() => expect(pestana.location.href).toBe('/api/documentos/7/fichero'))
})

test('desde el detalle del paso también se sube', async () => {
  abrir({ [ENVIAR]: { estado: 201, datos: entrega() } }, '/profe/proceso/1')

  expect(await screen.findByRole('button', { name: 'Subir documento' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Marcar como hecho' })).toBeNull()
  await elegir()
  await pulsarEnviar()

  expect(await screen.findByText('Pendiente de revisar')).toBeTruthy()
})

test('sin documentos que entregar, lo dice', async () => {
  abrir({ [VER_RECORRIDO]: { datos: con([tarea('en_curso')]) } })
  expect(await screen.findByText(/algún documento, lo verás aquí/)).toBeTruthy()
})

test('mientras cargan los documentos, lo dice', async () => {
  let responder = () => {}
  const espera = new Promise<void>((resolver) => (responder = resolver))
  abrir({ [VER]: { datos: [], espera } })

  expect(await screen.findByText('Cargando tus documentos…')).toBeTruthy()
  await act(async () => responder())
  expect(await screen.findByRole('button', { name: 'Subir documento' })).toBeTruthy()
})

test('si no cargan, lo dice', async () => {
  abrir({ [VER]: { estado: 500 } })
  expect((await screen.findByRole('alert')).textContent).toContain('No hemos podido cargar')
})

test.each<[string, Documento[], string | null]>([
  ['sin entregar', [], 'Llevas 5 días de 7 previstos'],
  ['rechazado', [RECHAZADA], 'Llevas 5 días de 7 previstos'],
  ['pendiente de revisar', [entrega()], null],
])('los días de un documento %s', async (_, entregas, texto) => {
  abrir({
    [VER_RECORRIDO]: { datos: con([paso({ dias_en_curso: 5, dias_esperados: 7 })]) },
    [VER]: { datos: entregas },
  })

  await screen.findByRole('heading', { name: 'Tarea 1' })
  expect(document.querySelector('.tiempo-paso')?.textContent ?? null).toBe(texto)
})
