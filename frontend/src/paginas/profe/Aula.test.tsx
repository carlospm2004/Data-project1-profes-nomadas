import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { type FaseRecorrido, type Material, type Tarea } from '../../api/clientas.ts'
import App from '../../App.tsx'
import { simularApi } from '../../pruebas/api.ts'
import { RECORRIDO, tarea } from '../../pruebas/datos.ts'
import { PROFE_ID } from '../../zonas/usuarios.ts'

const VER_RECORRIDO = `GET /api/clientas/${PROFE_ID}/recorrido?vista=profe`

afterEach(() => vi.restoreAllMocks())

const VIDEO: Material = {
  id: 10,
  tipo: 'video',
  titulo: 'Bienvenida',
  url_externa: null,
  tamano_bytes: 1000,
  duracion_seg: 420,
  tiene_fichero: true,
}
const PLANTILLA: Material = { ...VIDEO, id: 11, tipo: 'documento', titulo: 'Plantilla de CV' }
const WEB: Material = {
  ...VIDEO,
  id: 12,
  tipo: 'enlace',
  titulo: 'Web oficial',
  url_externa: 'https://ejemplo.org/',
  tiene_fichero: false,
}

const paso = (id: number, estado: Tarea['estado'], material: Material | null): Tarea => ({
  ...tarea(estado, id),
  material,
})
const fase = (id: number, orden: number, ...tareas: Tarea[]): FaseRecorrido => ({
  id,
  nombre: `Fase ${id}`,
  orden,
  tareas,
})

function abrir(fases: FaseRecorrido[], respuestas: Parameters<typeof simularApi>[0] = {}) {
  simularApi({ [VER_RECORRIDO]: { datos: { ...RECORRIDO, fases } }, ...respuestas })
  render(
    <MemoryRouter initialEntries={['/profe/aula']}>
      <App />
    </MemoryRouter>,
  )
}

/** Los títulos de los contenidos de una fase, en el orden en que se ven. */
async function titulosDe(nombre: string) {
  const tarjeta = (await screen.findByRole('heading', { name: nombre })).closest('section')!
  return within(tarjeta)
    .getAllByRole('listitem')
    .map((fila) => fila.querySelector('strong')!.textContent)
}

test('enseña los contenidos por fases, en el orden de sus pasos, y dice cuál es la actual', async () => {
  abrir([
    fase(1, 1, paso(1, 'hecha', VIDEO)),
    fase(2, 2, paso(2, 'en_curso', WEB), paso(3, 'pendiente', PLANTILLA)),
    fase(3, 3, paso(4, 'pendiente', VIDEO)),
  ])

  expect(await titulosDe('Fase 1')).toEqual(['Bienvenida'])
  expect(await titulosDe('Fase 2')).toEqual(['Web oficial', 'Plantilla de CV'])
  expect(await titulosDe('Fase 3')).toEqual(['Bienvenida'])
  expect(screen.getAllByText('Vídeo · 7 min')).toHaveLength(2)
  expect(screen.getAllByText('Ahora')).toHaveLength(1)
  expect(screen.getByText('Ahora').closest('section')!.textContent).toContain('Fase 2')
})

test('no repite un contenido en la misma fase ni enseña los de pasos omitidos', async () => {
  abrir([
    fase(1, 1, paso(1, 'hecha', VIDEO), paso(2, 'en_curso', VIDEO), paso(3, 'omitida', WEB)),
    fase(2, 2, paso(4, 'omitida', PLANTILLA)),
    fase(3, 3, paso(5, 'pendiente', null)),
  ])

  expect(await titulosDe('Fase 1')).toEqual(['Bienvenida'])
  // Las fases sin contenidos no salen
  expect(screen.queryByRole('heading', { name: 'Fase 2' })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Fase 3' })).toBeNull()
})

test('abre un vídeo o un documento en otra pestaña', async () => {
  const pestana = { location: { href: '' }, close: vi.fn() }
  vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window)
  abrir([fase(1, 1, paso(1, 'en_curso', VIDEO))], { 'HEAD /api/contenidos/10/fichero': {} })

  await userEvent.click(await screen.findByRole('button', { name: /Bienvenida/ }))

  await vi.waitFor(() => expect(pestana.location.href).toBe('/api/contenidos/10/fichero'))
})

test('si el fichero no está, lo explica sin salir del aula', async () => {
  const pestana = { location: { href: '' }, close: vi.fn() }
  vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window)
  abrir([fase(1, 1, paso(1, 'en_curso', VIDEO))], {
    'HEAD /api/contenidos/10/fichero': { estado: 404 },
  })

  await userEvent.click(await screen.findByRole('button', { name: /Bienvenida/ }))

  expect((await screen.findByRole('alert')).textContent).toBe(
    '«Bienvenida» no está disponible. Escríbenos y te lo hacemos llegar.',
  )
  expect(pestana.close).toHaveBeenCalled()
})

test('un enlace lleva directamente a su web', async () => {
  abrir([fase(1, 1, paso(1, 'en_curso', WEB))])

  const enlace = await screen.findByRole('link', { name: /Web oficial/ })
  expect(enlace.getAttribute('href')).toBe('https://ejemplo.org/')
  expect(enlace.getAttribute('target')).toBe('_blank')
})

test.each([
  ['sin perfil asignado', []],
  ['con un recorrido sin contenidos', [fase(1, 1, paso(1, 'en_curso', null))]],
])('%s, lo dice', async (_, fases) => {
  abrir(fases)
  expect(await screen.findByText(/los verás aquí/)).toBeTruthy()
})

test('se abre por arriba, aunque se llegue desde el final de otra pantalla', async () => {
  simularApi({ [VER_RECORRIDO]: { datos: RECORRIDO } })
  render(
    <MemoryRouter initialEntries={['/profe/proceso']}>
      <App />
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Mi proceso' })
  document.documentElement.scrollTop = 500

  await userEvent.click(screen.getByRole('link', { name: 'Aula' }))

  expect(screen.getByRole('heading', { name: 'Aula' })).toBeTruthy()
  expect(document.documentElement.scrollTop).toBe(0)
})

test('mientras carga, lo dice', async () => {
  abrir([fase(1, 1, paso(1, 'en_curso', VIDEO))])
  expect(screen.getByText('Cargando tu recorrido…')).toBeTruthy()
  expect(await screen.findByRole('heading', { name: 'Aula' })).toBeTruthy()
})

test('si no carga, lo dice', async () => {
  abrir([], { [VER_RECORRIDO]: { estado: 500 } })
  expect((await screen.findByRole('alert')).textContent).toContain('No hemos podido cargar')
  expect(screen.queryByRole('heading', { name: 'Aula' })).toBeNull()
})
