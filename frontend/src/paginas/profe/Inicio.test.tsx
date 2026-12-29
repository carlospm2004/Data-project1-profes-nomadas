import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import {
  type AvisoProgreso,
  type FaseRecorrido,
  type Progreso,
  type Recorrido,
  type Tarea,
} from '../../api/clientas.ts'
import App from '../../App.tsx'
import { simularApi } from '../../pruebas/api.ts'
import { RECORRIDO, tarea } from '../../pruebas/datos.ts'
import { PROFE_ID } from '../../zonas/usuarios.ts'

const VER_RECORRIDO = `GET /api/clientas/${PROFE_ID}/recorrido?vista=profe`
const VER_PROGRESO = `GET /api/clientas/${PROFE_ID}/progreso?vista=profe`

const paso = (id: number, estado: Tarea['estado'], datos: Partial<Tarea> = {}): Tarea => ({
  ...tarea(estado, id),
  ...datos,
})
const fase = (id: number, orden: number, ...tareas: Tarea[]): FaseRecorrido => ({
  id,
  nombre: `Fase ${id}`,
  orden,
  tareas,
})
const aviso = (
  tipo: AvisoProgreso['tipo'],
  tarea_id: number,
  comentario: string | null = null,
): AvisoProgreso => ({ tipo, tarea_id, comentario })

function abrir(
  recorrido: Partial<Recorrido>,
  progreso: Partial<Progreso> = {},
  respuestas: Parameters<typeof simularApi>[0] = {},
) {
  simularApi({
    [VER_RECORRIDO]: { datos: { ...RECORRIDO, ...recorrido } },
    [VER_PROGRESO]: { datos: { estado: 'activa', avisos: [], ...progreso } },
    ...respuestas,
  })
  render(
    <MemoryRouter initialEntries={['/profe']}>
      <App />
    </MemoryRouter>,
  )
}

/** La tarjeta del próximo paso. */
const proximo = async () => (await screen.findByText('Tu próximo paso')).closest('section')!

/** Los pasos de una de las listas de abajo. */
function pasosDe(titulo: string) {
  const lista = screen.getByRole('heading', { name: titulo }).closest('section')!
  return within(lista)
    .getAllByRole('listitem')
    .map((fila) => fila.querySelector('a')!.textContent)
}

test('enseña el próximo paso, que se puede abrir, y los dos siguientes', async () => {
  abrir(
    {
      fases: [
        fase(1, 1, paso(1, 'hecha'), paso(2, 'en_curso'), paso(3, 'omitida'), paso(4, 'pendiente')),
        fase(2, 2, paso(5, 'pendiente'), paso(6, 'pendiente')),
      ],
    },
    { avisos: [aviso('paso_disponible', 2)] },
  )

  const tarjeta = await proximo()
  expect(tarjeta.textContent).toContain('Tarea 2')
  expect(tarjeta.textContent).toContain('Te toca a ti')
  expect(tarjeta.textContent).toContain('Ya puedes hacerlo.')
  expect(pasosDe('Después')).toEqual(['Tarea 4', 'Tarea 5'])
  expect(screen.queryByText('También ahora')).toBeNull()
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)

  await userEvent.click(within(tarjeta).getByRole('link', { name: 'Ver el paso' }))
  expect(screen.getByRole('link', { name: 'Volver a mi proceso' })).toBeTruthy()
})

test('si depende del equipo, le dice que no tiene que hacer nada', async () => {
  abrir({ fases: [fase(1, 1, paso(1, 'en_curso', { depende_de: 'equipo' }))] })

  const { textContent } = await proximo()
  expect(textContent).toContain('Lo hacemos nosotras')
  expect(textContent).toContain('No tienes que hacer nada por ahora.')
  expect(screen.queryByText('Después')).toBeNull()
})

test('con dos fases a la vez, primero va lo que le toca a ella', async () => {
  abrir({
    fases: [
      fase(1, 1, paso(1, 'en_curso', { depende_de: 'externo' })),
      fase(2, 1, paso(2, 'en_curso'), paso(3, 'pendiente')),
    ],
  })

  expect((await proximo()).textContent).toContain('Tarea 2')
  expect(pasosDe('También ahora')).toEqual(['Tarea 1'])
  expect(pasosDe('Después')).toEqual(['Tarea 3'])
})

test('un documento rechazado va antes que todo, con el motivo', async () => {
  abrir(
    {
      fases: [
        fase(1, 1, paso(1, 'en_curso')),
        fase(2, 1, paso(2, 'en_curso', { tipo: 'subir', nombre: 'Subir tu CV' })),
      ],
    },
    {
      avisos: [
        aviso('documento_rechazado', 2, 'Falta la segunda página.'),
        aviso('paso_disponible', 1),
      ],
    },
  )

  const { textContent } = await proximo()
  expect(textContent).toContain('Subir tu CV')
  expect(textContent).toContain('Hay que corregir tu documento')
  expect(textContent).toContain('Falta la segunda página.')
  expect(pasosDe('También ahora')).toEqual(['Tarea 1'])
})

test('un documento ya entregado no le toca a ella: primero va lo que sí puede hacer', async () => {
  const entregado = { tipo: 'subir', documento: 'pendiente' } as const
  abrir({
    fases: [fase(1, 1, paso(1, 'en_curso', entregado)), fase(2, 1, paso(2, 'en_curso'))],
  })

  expect((await proximo()).textContent).toContain('Tarea 2')
  const lista = screen.getByRole('heading', { name: 'También ahora' }).closest('section')!
  expect(lista.textContent).toContain('Pendiente de revisar')
  expect(lista.textContent).not.toContain('Te toca a ti')
})

test.each([
  ['activa', true],
  ['pausada', false],
] as const)('si solo falta revisar su documento y está %s, lo dice', async (estado, conNota) => {
  const entregado = { tipo: 'subir', documento: 'pendiente' } as const
  abrir({ fases: [fase(1, 1, paso(1, 'en_curso', entregado))] }, { estado })

  const { textContent } = await proximo()
  expect(textContent).toContain('Pendiente de revisar')
  expect(textContent).not.toContain('Te toca a ti')
  expect(textContent!.includes('No tienes que hacer nada por ahora.')).toBe(conNota)
})

test('si se lo rechazan con el portal abierto, no dice también que está pendiente', async () => {
  // El recorrido se cargó antes de la revisión; el progreso, después
  const entregado = { tipo: 'subir', documento: 'pendiente' } as const
  abrir(
    { fases: [fase(1, 1, paso(1, 'en_curso', entregado))] },
    { avisos: [aviso('documento_rechazado', 1, 'Borroso.')] },
  )

  const { textContent } = await proximo()
  expect(textContent).toContain('Hay que corregir tu documento')
  expect(textContent).toContain('Te toca a ti')
  expect(textContent).not.toContain('Pendiente de revisar')
})

test.each([
  ['subir', 'Cuando lo tengas, súbelo.'],
  ['marcar', 'Cuando esté, márcalo como hecho.'],
] as const)('si depende de un tercero y es de %s, le dice cómo completarlo', async (tipo, texto) => {
  abrir({ fases: [fase(1, 1, paso(1, 'en_curso', { tipo, depende_de: 'externo' }))] })

  expect((await proximo()).textContent).toContain(texto)
})

test('con dos documentos rechazados, el segundo también se ve en la lista', async () => {
  abrir(
    { fases: [fase(1, 1, paso(1, 'en_curso')), fase(2, 1, paso(2, 'en_curso'))] },
    { avisos: [aviso('documento_rechazado', 1, ''), aviso('documento_rechazado', 2, 'Borroso.')] },
  )

  // Sin motivo, le dice cómo saberlo
  expect((await proximo()).textContent).toContain('Escríbenos y te contamos qué falta.')
  const lista = screen.getByRole('heading', { name: 'También ahora' }).closest('section')!
  expect(lista.textContent).toContain('Hay que corregir tu documento')
})

const A_MEDIAS = [fase(1, 1, paso(1, 'en_curso'))]

test('de un paso sin tiempos visibles no enseña ninguno', async () => {
  // Así llega de la API, con ?vista=profe, cuando el admin no los enseña
  abrir(
    { fases: [fase(1, 1, paso(1, 'en_curso'), paso(2, 'pendiente'))] },
    { avisos: [aviso('paso_disponible', 1)], ritmo: null },
  )

  expect((await proximo()).textContent).toContain('Ya puedes hacerlo.')
  expect(document.body.textContent).not.toMatch(/días?\b|previsto|Vas |empujón/)
  expect(screen.queryByRole('region', { name: '¿Voy bien?' })).toBeNull()
})

test.each<[string, Partial<Tarea>, string | null]>([
  ['a tiempo', { dias_en_curso: 5, dias_esperados: 7 }, 'Llevas 5 días de 7 previstos'],
  ['un solo día', { dias_en_curso: 1, dias_esperados: 1 }, 'Llevas 1 día de 1 previsto'],
  ['empieza hoy', { dias_en_curso: 0, dias_esperados: 7 }, '7 días previstos'],
  ['sin días previstos', { dias_en_curso: 5 }, 'Llevas 5 días'],
  ['empieza hoy y sin días previstos', { dias_en_curso: 0 }, null],
  ['ya entregado', { dias_en_curso: 9, dias_esperados: 7, documento: 'pendiente' }, null],
])('los días del próximo paso: %s', async (_, datos, texto) => {
  abrir({ fases: [fase(1, 1, paso(1, 'en_curso', datos))] })

  const tiempo = (await proximo()).querySelector('.tiempo-paso')
  expect(tiempo?.textContent ?? null).toBe(texto)
})

test.each([
  ['profe', 'Si necesitas ayuda, escríbenos.'],
  ['equipo', 'Estamos en ello. Si tienes dudas, escríbenos.'],
  ['externo', 'Si no tienes noticias, escríbenos.'],
] as const)('avisa del retraso de un paso de %s', async (depende_de, ayuda) => {
  const datos = { depende_de, dias_en_curso: 9, dias_esperados: 7 }
  abrir(
    { fases: [fase(1, 1, paso(1, 'en_curso', datos))] },
    { avisos: [aviso('paso_con_retraso', 1)] },
  )

  const { textContent } = await proximo()
  expect(textContent).toContain('Está tardando más de lo previsto')
  expect(textContent).toContain(ayuda)
  expect(textContent).not.toMatch(/Ya puedes hacerlo|No tienes que hacer nada|márcalo/)
})

test('con un rechazo y un retraso, lo que importa es corregirlo', async () => {
  abrir(
    { fases: [fase(1, 1, paso(1, 'en_curso', { tipo: 'subir', documento: 'rechazado' }))] },
    { avisos: [aviso('documento_rechazado', 1, 'Falta la firma.'), aviso('paso_con_retraso', 1)] },
  )

  const { textContent } = await proximo()
  expect(textContent).toContain('Falta la firma.')
  expect(textContent).not.toContain('Está tardando')
})

test('el retraso de otro paso en marcha se dice en su fila', async () => {
  abrir(
    {
      fases: [
        fase(1, 1, paso(1, 'en_curso')),
        fase(2, 1, paso(2, 'en_curso', { depende_de: 'externo' })),
      ],
    },
    { avisos: [aviso('paso_con_retraso', 2)] },
  )

  expect((await proximo()).textContent).not.toContain('Está tardando')
  expect(screen.getByText('Depende de un tercero · Está tardando más de lo previsto')).toBeTruthy()
})

const TRAMO = {
  desde: 'Empieza',
  hasta: 'Primer contacto',
  dias: 20,
  normal: { dias_p25: 9.6, dias_p75: 35.2, dias_p90: 50 },
}

test.each([
  ['bien', 'Vas bien', /entre 10 y 35 días\.$/],
  ['lento', 'Vas más despacio', /cada recorrido lleva su tiempo/],
  ['empujon', 'Te vendría bien un empujón', /Escríbenos/],
] as const)('¿voy bien?: %s', async (resultado, titulo, texto) => {
  abrir({ fases: A_MEDIAS }, { ritmo: { resultado, tramo: TRAMO } })

  const tarjeta = within(await screen.findByRole('region', { name: '¿Voy bien?' }))
  expect(tarjeta.getByRole('heading', { name: titulo })).toBeTruthy()
  expect(tarjeta.getByText('Llevas 20 días')).toBeTruthy()
  expect(tarjeta.getByText(/^Lo habitual de «Empieza» a «Primer contacto»/).textContent).toMatch(texto)
})

test.each([
  ['sin hitos', null],
  ['sin datos de otras profes', { ...TRAMO, normal: null }],
])('¿voy bien? no sale %s', async (_, tramo) => {
  abrir({ fases: A_MEDIAS }, { ritmo: { resultado: 'sin-datos', tramo } })

  await proximo()
  expect(screen.queryByRole('region', { name: '¿Voy bien?' })).toBeNull()
})

test.each(['profe', 'externo'] as const)('en pausa no le pide un paso de %s', async (depende_de) => {
  abrir({ fases: [fase(1, 1, paso(1, 'en_curso', { depende_de }))] }, { estado: 'pausada' })

  expect((await proximo()).textContent).not.toMatch(/Ya puedes hacerlo|márcalo|súbelo/)
  expect(screen.getByText('Tu recorrido está en pausa')).toBeTruthy()
})

test.each<[string, Partial<Recorrido>, Progreso['estado'], RegExp]>([
  ['sin perfil', { fases: [] }, 'activa', /aquí verás tu próximo paso/],
  [
    'con todo hecho',
    { fases: [fase(1, 1, paso(1, 'hecha'), paso(2, 'omitida'))] },
    'activa',
    /no te queda ningún paso/,
  ],
  [
    'con el recorrido cerrado a medias',
    { fecha_fin: '2026-12-01', fases: A_MEDIAS },
    'activa',
    /ya está cerrado/,
  ],
  ['de baja', { fases: A_MEDIAS }, 'baja', /ya está cerrado/],
  ['colocada', { fases: A_MEDIAS }, 'colocada', /Enhorabuena por tu trabajo/],
  [
    'colocada, con el recorrido cerrado y pasos sin hacer',
    { fecha_fin: '2026-12-01', fases: A_MEDIAS },
    'colocada',
    /Enhorabuena por tu trabajo/,
  ],
])('%s, lo dice y no hay próximo paso', async (_, recorrido, estado, mensaje) => {
  abrir(recorrido, { estado })
  expect(await screen.findByText(mensaje)).toBeTruthy()
  expect(screen.queryByText('Tu próximo paso')).toBeNull()
})

test('mientras carga, lo dice', async () => {
  abrir({})
  expect(await screen.findByText('Cargando tu próximo paso…')).toBeTruthy()
  expect(await proximo()).toBeTruthy()
})

test('si no carga el progreso, lo dice y sigue viendo su viaje', async () => {
  abrir({}, {}, { [VER_PROGRESO]: { estado: 500 } })

  expect((await screen.findByRole('alert')).textContent).toContain(
    'No hemos podido cargar tu próximo paso.',
  )
  expect(screen.getByRole('heading', { name: 'Hola, Marina' })).toBeTruthy()
})
