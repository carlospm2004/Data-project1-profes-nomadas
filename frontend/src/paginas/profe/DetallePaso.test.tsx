import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { type Recorrido, type Tarea } from '../../api/clientas.ts'
import App from '../../App.tsx'
import { simularApi } from '../../pruebas/api.ts'
import { RECORRIDO, tarea } from '../../pruebas/datos.ts'
import { PROFE_ID } from '../../zonas/usuarios.ts'

const VER_RECORRIDO = `GET /api/clientas/${PROFE_ID}/recorrido?vista=profe`
const COMPLETAR = 'PATCH /api/tareas/1'
const MARCAR = { name: 'Marcar como hecho' }

afterEach(() => vi.restoreAllMocks())

const con = (paso: Partial<Tarea>, datos: Partial<Recorrido> = {}): Recorrido => ({
  ...RECORRIDO,
  ...datos,
  fases: [{ id: 1, nombre: 'CV', orden: 1, tareas: [{ ...tarea('en_curso', 1), ...paso }] }],
})

function abrir(ruta = '/profe/proceso/1') {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <App />
    </MemoryRouter>,
  )
}

test('se abre desde la lista y se puede volver', async () => {
  simularApi({ [VER_RECORRIDO]: { datos: con({}) } })
  abrir('/profe/proceso')

  await userEvent.click(await screen.findByRole('link', { name: 'Tarea 1' }))
  expect(screen.getByRole('heading', { name: 'Tarea 1' })).toBeTruthy()

  await userEvent.click(screen.getByRole('link', { name: 'Volver a mi proceso' }))
  expect(screen.getByRole('heading', { name: 'Mi proceso' })).toBeTruthy()
})

test('al marcarlo pide confirmación y actualiza el avance', async () => {
  const respuestas = { [VER_RECORRIDO]: { datos: con({}) }, [COMPLETAR]: { datos: {} } }
  const peticiones = simularApi(respuestas)
  abrir()

  await userEvent.click(await screen.findByRole('button', MARCAR))
  expect(peticiones).toHaveLength(1) // todavía no se ha marcado nada
  expect(screen.getByRole('dialog').textContent).toContain('con la fecha de hoy')
  respuestas[VER_RECORRIDO] = { datos: con({ estado: 'hecha' }) }
  await userEvent.click(screen.getAllByRole('button', MARCAR)[1])

  expect(await screen.findByText('Este paso ya está completado.')).toBeTruthy()
  expect(screen.getByText('Has terminado tu recorrido')).toBeTruthy()
  expect(screen.queryByRole('button', MARCAR)).toBeNull()
  expect(peticiones[1]).toEqual({ peticion: COMPLETAR, datos: { estado: 'hecha' } })
})

test.each([
  ['pendiente', true],
  ['en_curso', false],
] as const)('con el paso %s, avisar de que se adelanta: %s', async (estado, avisa) => {
  simularApi({ [VER_RECORRIDO]: { datos: con({ estado }) } })
  abrir()

  await userEvent.click(await screen.findByRole('button', MARCAR))

  expect(screen.queryByText(/pasos anteriores sin completar/) !== null).toBe(avisa)
})

test('si se marca pero falla la actualización, el recorrido sigue y se puede reintentar', async () => {
  const respuestas: Parameters<typeof simularApi>[0] = {
    [VER_RECORRIDO]: { datos: con({}) },
    [COMPLETAR]: { datos: {} },
  }
  const peticiones = simularApi(respuestas)
  abrir()

  await userEvent.click(await screen.findByRole('button', MARCAR))
  respuestas[VER_RECORRIDO] = { estado: 500 }
  await userEvent.click(screen.getAllByRole('button', MARCAR)[1])

  expect((await screen.findByRole('alert')).textContent).toContain('Tu cambio está guardado')
  expect(screen.getByRole('heading', { name: 'Tarea 1' })).toBeTruthy()
  expect(screen.queryByRole('button', MARCAR)).toBeNull() // no se puede marcar dos veces

  // Si vuelve a fallar, el aviso sigue
  await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
  expect(await screen.findByRole('button', { name: 'Actualizar' })).toBeTruthy()

  respuestas[VER_RECORRIDO] = { datos: con({ estado: 'hecha' }) }
  await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }))

  expect(await screen.findByText('Este paso ya está completado.')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(peticiones.filter(({ peticion }) => peticion === COMPLETAR)).toHaveLength(1)
})

test('lo que ha cambiado el equipo se ve al cambiar de pantalla, sin recargar', async () => {
  const entregado = { tipo: 'subir', documento: 'pendiente' } as const
  const respuestas = { [VER_RECORRIDO]: { datos: con(entregado) } }
  simularApi(respuestas)
  abrir('/profe/dudas')
  await screen.findByRole('heading', { name: 'Dudas' })

  respuestas[VER_RECORRIDO] = { datos: con({ ...entregado, documento: 'rechazado' }) }
  await userEvent.click(screen.getByRole('link', { name: 'Proceso' }))

  expect(await screen.findByText('Te toca a ti')).toBeTruthy()
  expect(screen.queryByText('Pendiente de revisar')).toBeNull()
})

test('si al cambiar de pantalla no se puede volver a pedir, sigue viendo lo de antes', async () => {
  const respuestas: Parameters<typeof simularApi>[0] = { [VER_RECORRIDO]: { datos: con({}) } }
  const peticiones = simularApi(respuestas)
  abrir('/profe/proceso')
  await screen.findByRole('link', { name: 'Tarea 1' })

  respuestas[VER_RECORRIDO] = { estado: 500 }
  await userEvent.click(screen.getByRole('link', { name: 'Tarea 1' }))

  expect(await screen.findByRole('button', MARCAR)).toBeTruthy()
  expect(peticiones.filter(({ peticion }) => peticion === VER_RECORRIDO)).toHaveLength(2)
  expect(screen.queryByRole('alert')).toBeNull()
})

test('una respuesta de antes que llega tarde no tapa el paso ya marcado', async () => {
  let llegar = () => {}
  const espera = new Promise<void>((resolver) => (llegar = resolver))
  const respuestas: Parameters<typeof simularApi>[0] = {
    [VER_RECORRIDO]: { datos: con({}) },
    [COMPLETAR]: { datos: {} },
  }
  simularApi(respuestas)
  abrir('/profe/proceso')
  await screen.findByRole('link', { name: 'Tarea 1' })

  // La que se pide al abrir el paso se queda esperando
  respuestas[VER_RECORRIDO] = { datos: con({}), espera }
  await userEvent.click(screen.getByRole('link', { name: 'Tarea 1' }))
  respuestas[VER_RECORRIDO] = { datos: con({ estado: 'hecha' }) }
  await userEvent.click(screen.getByRole('button', MARCAR))
  await userEvent.click(screen.getAllByRole('button', MARCAR)[1])
  expect(await screen.findByText('Este paso ya está completado.')).toBeTruthy()

  await act(async () => {
    llegar()
    await new Promise((resolver) => setTimeout(resolver, 20))
  })
  expect(screen.getByText('Este paso ya está completado.')).toBeTruthy()
})

test('si cancela, no se marca', async () => {
  const peticiones = simularApi({ [VER_RECORRIDO]: { datos: con({}) } })
  abrir()

  await userEvent.click(await screen.findByRole('button', MARCAR))
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(peticiones).toHaveLength(1)
})

test.each([
  [409, 'Antes hay que completar «Otro».', 'Antes hay que completar «Otro».'],
  [500, 'Fallo interno', 'No hemos podido marcarlo. Vuelve a intentarlo en un momento.'],
])('si la API responde %i, lo dice y deja reintentar', async (estado, detail, mensaje) => {
  simularApi({ [VER_RECORRIDO]: { datos: con({}) }, [COMPLETAR]: { estado, datos: { detail } } })
  abrir()

  await userEvent.click(await screen.findByRole('button', MARCAR))
  await userEvent.click(screen.getAllByRole('button', MARCAR)[1])

  expect((await screen.findByRole('alert')).textContent).toBe(mensaje)
  expect(screen.getByRole('button', MARCAR)).toBeTruthy()
})

test('un paso que depende de un tercero también lo marca ella', async () => {
  simularApi({ [VER_RECORRIDO]: { datos: con({ depende_de: 'externo' }) } })
  abrir()

  expect(await screen.findByRole('button', MARCAR)).toBeTruthy()
})

const BLOQUEADA = { estado: 'pendiente', bloqueada_por: { nombre: 'Otro', fase: 'Inicio' } } as const
test.each<[string, Recorrido, RegExp]>([
  ['es del equipo', con({ depende_de: 'equipo' }), /Lo marcaremos nosotras/],
  ['está bloqueado', con(BLOQUEADA), /Antes hay que completar «Otro», de la fase «Inicio»/],
  ['está omitido', con({ estado: 'omitida' }), /No tienes que hacer este paso/],
  ['es de subir y está omitido', con({ tipo: 'subir', estado: 'omitida' }), /No tienes que hacer/],
  ['el recorrido está cerrado', con({}, { fecha_fin: '2026-12-01' }), /ya está cerrado/],
])('no se puede marcar si %s, y dice por qué', async (_, datos, motivo) => {
  simularApi({ [VER_RECORRIDO]: { datos } })
  abrir()

  expect(await screen.findByText(motivo)).toBeTruthy()
  expect(screen.queryByRole('button', MARCAR)).toBeNull()
})

const MATERIAL: NonNullable<Tarea['material']> = {
  id: 5,
  tipo: 'documento',
  titulo: 'Plantilla de CV',
  url_externa: null,
  tamano_bytes: 35 * 1024,
  duracion_seg: null,
  tiene_fichero: true,
}

test('enseña el material y las preguntas del paso', async () => {
  const preguntas = [{ id: 1, pregunta: '¿En qué formato?', respuesta: 'En PDF.' }]
  simularApi({ [VER_RECORRIDO]: { datos: con({ material: MATERIAL, preguntas }) } })
  abrir()

  expect(await screen.findByRole('button', { name: /Plantilla de CV/ })).toBeTruthy()
  expect(screen.getByText('Documento · 35 KB')).toBeTruthy()
  expect(screen.getByText('¿En qué formato?')).toBeTruthy()
  expect(screen.getByText('En PDF.')).toBeTruthy()
})

test('si el fichero del material no está, se lo explica sin salir del paso', async () => {
  vi.spyOn(window, 'open').mockReturnValue(null)
  simularApi({
    [VER_RECORRIDO]: { datos: con({ material: MATERIAL }) },
    'HEAD /api/contenidos/5/fichero': { estado: 404 },
  })
  abrir()

  await userEvent.click(await screen.findByRole('button', { name: /Plantilla de CV/ }))

  expect((await screen.findByRole('alert')).textContent).toBe(
    '«Plantilla de CV» no está disponible. Escríbenos y te lo hacemos llegar.',
  )
  expect(screen.getByRole('heading', { name: 'Tarea 1' })).toBeTruthy()
})

test('el material que es un enlace a otra web se abre directamente', async () => {
  const url = 'https://example.com/'
  const material = { ...MATERIAL, tipo: 'enlace' as const, url_externa: url, tiene_fichero: false }
  simularApi({ [VER_RECORRIDO]: { datos: con({ material }) } })
  abrir()

  const enlace = await screen.findByRole('link', { name: /Plantilla de CV/ })
  expect(enlace.getAttribute('href')).toBe(url)
})

test('un paso que no es de su recorrido', async () => {
  simularApi({ [VER_RECORRIDO]: { datos: con({}) } })
  abrir('/profe/proceso/99')

  expect(await screen.findByText('Este paso no está en tu recorrido.')).toBeTruthy()
})

test.each<[string, Partial<Tarea>, Partial<Recorrido>, string | null]>([
  ['en curso', { dias_en_curso: 5, dias_esperados: 7 }, {}, 'Llevas 5 días de 7 previstos'],
  ['sin empezar', { estado: 'pendiente', dias_esperados: 7 }, {}, '7 días previstos'],
  ['sin tiempos visibles', {}, {}, null],
  ['hecho', { estado: 'hecha', dias_esperados: 7 }, {}, null],
  ['cerrado', { dias_en_curso: 5, dias_esperados: 7 }, { fecha_fin: '2026-12-01' }, null],
])('los días de un paso: %s', async (_, datos, recorrido, texto) => {
  simularApi({ [VER_RECORRIDO]: { datos: con(datos, recorrido) } })
  abrir()

  await screen.findByRole('heading', { name: 'Tarea 1' })
  expect(document.querySelector('.tiempo-paso')?.textContent ?? null).toBe(texto)
})
