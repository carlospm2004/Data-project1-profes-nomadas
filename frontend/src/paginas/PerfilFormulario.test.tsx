import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, test } from 'vitest'
import { type ClientaDeUnaFase, type Perfil } from '../api/perfiles.ts'
import { simularApi } from '../pruebas/api.ts'
import { CLIENTA, FASE } from '../pruebas/datos.ts'
import PerfilFormulario from './PerfilFormulario.tsx'

const CV = { ...FASE, id: 3, nombre: 'CV y carta' }
const OFERTA = { ...FASE, id: 4, nombre: 'Oferta' }
const LLEGADA = { ...FASE, id: 5, nombre: 'Llegada' }
const enPerfil = ({ id, nombre, pais, total_pasos }: typeof FASE, orden: number) => ({
  id,
  nombre,
  pais,
  total_pasos,
  orden,
})
const PERFIL: Perfil = {
  id: 1,
  nombre: 'Crèche · España → Irlanda',
  descripcion: null,
  activo: true,
  programa_id: 1,
  programa: 'crèche',
  pais_origen_id: 3,
  origen: 'España',
  pais_destino_id: 1,
  destino: 'Irlanda',
  total_fases: 2,
  clientas_activas: 2,
  fases: [enPerfil(CV, 1), enPerfil(OFERTA, 2)],
}
const pais = (id: number, nombre: string) => ({ id, nombre, codigo_iso: 'XX' })
const ANA: ClientaDeUnaFase = { id: 1, nombre: 'Ana', pasos_que_cambian: 2, pasos_que_conserva: 3 }
const BEA: ClientaDeUnaFase = { id: 2, nombre: 'Bea', pasos_que_cambian: 4, pasos_que_conserva: 0 }

function simular(cambios: Parameters<typeof simularApi>[0] = {}) {
  return simularApi({
    'GET /api/fases': { datos: [CV, OFERTA, LLEGADA] },
    'GET /api/paises': { datos: [pais(1, 'Irlanda'), pais(3, 'España')] },
    'GET /api/programas': { datos: [{ id: 1, nombre: 'crèche' }] },
    'GET /api/perfiles/1': { datos: PERFIL },
    'GET /api/perfiles/1/fases/4/clientas': { datos: [ANA, BEA] },
    'GET /api/perfiles/1/fases/5/clientas': { datos: [ANA, BEA] },
    'GET /api/clientas': { datos: [{ ...CLIENTA, id: 1 }] },
    'PATCH /api/perfiles/1': { datos: PERFIL },
    ...cambios,
  })
}

function abrir() {
  render(
    <MemoryRouter initialEntries={['/perfiles/1']}>
      <Routes>
        <Route path="/perfiles/:id" element={<PerfilFormulario />} />
        <Route path="/perfiles" element={<p>Listado</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

type Peticiones = ReturnType<typeof simularApi>
const guardado = (peticiones: Peticiones) =>
  peticiones.filter(({ peticion }) => peticion.startsWith('PATCH')).map(({ datos }) => datos)
const pulsar = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
const ventana = async (name: string) => within(await screen.findByRole('dialog', { name }))

async function anadir(nombre: string) {
  await userEvent.selectOptions(await screen.findByLabelText('Fase para añadir'), nombre)
  await pulsar('Añadir fase')
}

test('al quitar una fase pregunta a quién y dice qué conserva cada una', async () => {
  const peticiones = simular()
  abrir()
  await pulsar('Quitar "Oferta"')
  await pulsar('Guardar cambios')

  const v = await ventana('¿A quién le quitamos la fase?')
  expect(guardado(peticiones)).toHaveLength(0)
  expect(v.getByText('Se le quitan 2 pasos y conserva 3')).toBeTruthy()
  expect(v.getByRole('button', { name: 'Quitarla solo del perfil' })).toBeTruthy()

  await userEvent.click(v.getByRole('checkbox', { name: /Ana/ }))
  await userEvent.click(v.getByRole('button', { name: 'Quitársela a 1 clienta' }))

  expect(await screen.findByText('Listado')).toBeTruthy()
  expect(guardado(peticiones)).toMatchObject([
    { fases: [{ fase_id: 3, orden: 1 }], clientas_por_fase: [{ fase_id: 4, clientas: [1] }] },
  ])
})

test('si cambian dos fases, pregunta por cada una y guarda todo al final', async () => {
  const peticiones = simular()
  abrir()
  await pulsar('Quitar "Oferta"')
  await anadir('Llegada')
  await pulsar('Guardar cambios')

  let v = await ventana('¿A quién le quitamos la fase? (1 de 2)')
  await userEvent.click(v.getByRole('checkbox', { name: 'Marcar todas' }))
  await userEvent.click(v.getByRole('button', { name: 'Quitársela a 2 clientas y seguir' }))

  v = await ventana('¿Quién recibe la fase? (2 de 2)')
  expect(guardado(peticiones)).toHaveLength(0)
  // Lo marcado en la primera no pasa a la segunda
  await userEvent.click(v.getByRole('button', { name: 'Añadir sin dársela a ninguna' }))

  expect(await screen.findByText('Listado')).toBeTruthy()
  expect(guardado(peticiones)).toMatchObject([
    {
      clientas_por_fase: [
        { fase_id: 4, clientas: [1, 2] },
        { fase_id: 5, clientas: [] },
      ],
    },
  ])
})

test('si se cancela no se guarda nada, y las fases siguen como se dejaron', async () => {
  const peticiones = simular()
  abrir()
  await anadir('Llegada')
  await pulsar('Guardar cambios')
  await userEvent.click((await ventana('¿Quién recibe la fase?')).getByRole('button', { name: 'Cancelar' }))

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('link', { name: 'Llegada' })).toBeTruthy()
  expect(guardado(peticiones)).toHaveLength(0)
})

test('no pregunta si solo cambia el orden, ni si no afecta a ninguna clienta', async () => {
  const peticiones = simular({ 'GET /api/perfiles/1/fases/5/clientas': { datos: [] } })
  abrir()
  await userEvent.clear(await screen.findByLabelText('Orden de "Oferta"'))
  await userEvent.type(screen.getByLabelText('Orden de "Oferta"'), '3')
  await anadir('Llegada')
  await pulsar('Guardar cambios')

  expect(await screen.findByText('Listado')).toBeTruthy()
  expect(guardado(peticiones)).toHaveLength(1)
})

test('si no se puede saber a quién afecta, no guarda y lo dice', async () => {
  const peticiones = simular({ 'GET /api/perfiles/1/fases/4/clientas': { estado: 500 } })
  abrir()
  await pulsar('Quitar "Oferta"')
  await pulsar('Guardar cambios')

  expect((await screen.findByRole('alert')).textContent).toContain('No se ha podido guardar.')
  expect(guardado(peticiones)).toHaveLength(0)
})

test('si alguna ha avanzado mientras se elegía, lo dice en la ventana', async () => {
  const detail = 'A alguna de las clientas elegidas ya no le afecta el cambio de fases.'
  simular({ 'PATCH /api/perfiles/1': { estado: 422, datos: { detail } } })
  abrir()
  await pulsar('Quitar "Oferta"')
  await pulsar('Guardar cambios')
  const v = await ventana('¿A quién le quitamos la fase?')
  await userEvent.click(v.getByRole('button', { name: 'Quitarla solo del perfil' }))

  await waitFor(() => expect(v.getByRole('alert').textContent).toContain('ver la lista al día'))
  expect(v.getByRole('alert').textContent).toContain(detail)
})

test.each([
  ['ha quitado una fase', [enPerfil(CV, 1)]],
  ['ha cambiado el orden', [enPerfil(CV, 2), enPerfil(OFERTA, 1)]],
])('si otra persona %s, no guarda encima y pide recargar', async (_, fases) => {
  const respuestas = { 'GET /api/perfiles/1': { datos: PERFIL } }
  const peticiones = simular(respuestas)
  abrir()
  await anadir('Llegada')
  respuestas['GET /api/perfiles/1'].datos = { ...PERFIL, fases }
  await pulsar('Guardar cambios')

  expect((await screen.findByRole('alert')).textContent).toContain('Recarga la página')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(guardado(peticiones)).toHaveLength(0)
})

test('mientras carga lo dice, y si falla también', async () => {
  simular({ 'GET /api/perfiles/1': { estado: 500 } })
  abrir()
  expect(screen.getByRole('status').textContent).toContain('Cargando')
  expect(await screen.findByRole('alert')).toBeTruthy()
})
