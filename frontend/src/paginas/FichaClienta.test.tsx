import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { type Ficha } from '../api/fichas.ts'
import App from '../App.tsx'
import { simularApi } from '../pruebas/api.ts'
import { FICHA } from '../pruebas/datos.ts'

const CON_PERFIL: Partial<Ficha> = { perfil: 'Crèche · España → Irlanda' }

function abrir(
  ruta: string,
  ficha: Partial<Ficha> = {},
  respuestas: Parameters<typeof simularApi>[0] = {},
) {
  const peticiones = simularApi({
    'GET /api/programas': { datos: [{ id: 1, nombre: 'crèche' }] },
    'GET /api/paises': {
      datos: [
        { id: 3, codigo_iso: 'ES', nombre: 'España' },
        { id: 1, codigo_iso: 'IE', nombre: 'Irlanda' },
      ],
    },
    'GET /api/equipo': { datos: [{ id: 1, nombre: 'Laura' }] },
    'GET /api/clientas/7': { datos: { ...FICHA, ...ficha } },
    ...respuestas,
  })
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <App />
    </MemoryRouter>,
  )
  return { enviadas: () => peticiones.filter(({ peticion }) => !peticion.startsWith('GET')) }
}

const boton = (name: string) => screen.getByRole('button', { name })
const pulsar = async (name: string) =>
  userEvent.click(await screen.findByRole('button', { name }))
const enVentana = () => within(screen.getByRole('dialog'))

async function escribir(campo: string, texto: string) {
  const caja = await screen.findByLabelText(campo)
  await userEvent.clear(caja)
  if (texto) await userEvent.type(caja, texto)
}

async function rellenarAlta() {
  await escribir('Nombre', 'Marina')
  await escribir('Apellidos', 'Prueba')
  await escribir('Correo', 'marina@example.com')
  await userEvent.selectOptions(screen.getByLabelText('Programa'), 'Crèche')
  await userEvent.selectOptions(screen.getByLabelText('País de origen'), 'España')
  await userEvent.selectOptions(screen.getByLabelText('País de destino'), 'Irlanda')
  await pulsar('Crear clienta')
}

test('al dar de alta a una clienta se abre su ficha para asignarle un perfil', async () => {
  const { enviadas } = abrir('/clientas/nueva', {}, {
    'POST /api/clientas': { estado: 201, datos: FICHA },
    'GET /api/clientas/7/perfiles': { datos: [{ id: 4, nombre: CON_PERFIL.perfil, pasos: 19, anteriores: [] }] },
    'POST /api/clientas/7/asignaciones': {
      estado: 201,
      datos: { asignacion_id: 1, tareas_generadas: 19 },
    },
  })
  await rellenarAlta()

  expect(await screen.findByRole('heading', { name: 'Ficha de Marina' })).toBeTruthy()
  // Los opcionales vacíos y la fecha de hoy no se envían
  expect(enviadas()[0].datos).toEqual({
    nombre: 'Marina',
    apellidos: 'Prueba',
    email: 'marina@example.com',
    programa_id: 1,
    pais_origen_id: 3,
    pais_destino_id: 1,
  })

  await pulsar('Asignar perfil')
  await userEvent.selectOptions(
    await enVentana().findByRole('combobox'),
    'Crèche · España → Irlanda',
  )
  await userEvent.click(enVentana().getByRole('button', { name: /Confirmar/ }))
  expect((await screen.findByRole('link', { name: /Ver recorrido/ })).getAttribute('href')).toBe(
    '/clientas/7/recorrido',
  )
  expect(screen.getByLabelText<HTMLSelectElement>('Programa').disabled).toBe(true)
})

test('si el correo está repetido lo dice y no borra lo escrito', async () => {
  abrir('/clientas/nueva', {}, {
    'POST /api/clientas': { estado: 409, datos: { detail: 'Ya hay una clienta con ese email.' } },
  })
  await rellenarAlta()

  expect((await screen.findByRole('alert')).textContent).toBe('Ya hay una clienta con ese email.')
  expect(screen.getByLabelText<HTMLInputElement>('Nombre').value).toBe('Marina')
})

test.each([
  ['Nombre', '   '],
  ['Correo', 'marina@ejemplo'],
])('no envía un %s incorrecto', async (campo, texto) => {
  const { enviadas } = abrir('/clientas/7')
  await escribir(campo, texto)
  await pulsar('Guardar cambios')
  expect(enviadas()).toEqual([])
})

test('al editar solo envía lo que cambia, y un opcional vacío como null', async () => {
  const { enviadas } = abrir('/clientas/7', { telefono: '600 000 000' }, {
    'PATCH /api/clientas/7': { datos: { ...FICHA, nivel_ingles: 'B2' } },
  })
  await escribir('Teléfono (opcional)', '')
  await userEvent.selectOptions(screen.getByLabelText('Nivel de inglés'), 'B2')
  await pulsar('Guardar cambios')

  expect((await screen.findByRole('status')).textContent).toBe('Cambios guardados.')
  expect(enviadas()[0].datos).toEqual({ telefono: null, nivel_ingles: 'B2' })
})

test('no pisa lo que ha cambiado otra persona del equipo', async () => {
  const { enviadas } = abrir('/clientas/7', { telefono: '111' }, {
    // Al pausarla llega la ficha al día, con el teléfono que ha puesto otra persona
    'PATCH /api/clientas/7/estado': { datos: { ...FICHA, telefono: '999', estado: 'pausada' } },
    'PATCH /api/clientas/7': { datos: { ...FICHA, telefono: '999', titulacion: 'Magisterio' } },
  })
  await escribir('Titulación (opcional)', 'Magisterio')
  await pulsar('Poner en pausa')
  await userEvent.click(enVentana().getByRole('button', { name: 'Poner en pausa' }))
  await screen.findByRole('button', { name: 'Volver a activa' })
  expect(screen.getByLabelText<HTMLInputElement>('Teléfono (opcional)').value).toBe('999')

  await pulsar('Guardar cambios')
  await screen.findByText('Cambios guardados.')
  expect(enviadas()[1].datos).toEqual({ titulacion: 'Magisterio' })
})

test('conserva lo que se escribe mientras guarda', async () => {
  abrir('/clientas/7', {}, {
    'PATCH /api/clientas/7': { datos: { ...FICHA, titulacion: 'Magisterio' } },
  })
  await escribir('Titulación (opcional)', 'Magisterio')
  fireEvent.click(boton('Guardar cambios'))
  const telefono = screen.getByLabelText<HTMLInputElement>('Teléfono (opcional)')
  fireEvent.change(telefono, { target: { value: '555' } })

  await screen.findByRole('button', { name: 'Guardar cambios' })
  expect(telefono.value).toBe('555')
  expect(screen.queryByText('Cambios guardados.')).toBeNull() // el teléfono aún no lo está
})

test('una responsable que ya no está en el equipo se sigue viendo', async () => {
  abrir('/clientas/7')
  const lista = await screen.findByLabelText<HTMLSelectElement>('Responsable')
  expect(lista.selectedOptions[0].textContent).toBe('Carles')
})

test.each<[string, Partial<Ficha>]>([
  ['con perfil', CON_PERFIL],
  ['colocada', { estado: 'colocada' }],
])('%s, no se puede cambiar el programa ni los países', async (_, ficha) => {
  abrir('/clientas/7', ficha)
  for (const campo of ['Programa', 'País de origen', 'País de destino']) {
    expect((await screen.findByLabelText<HTMLSelectElement>(campo)).disabled).toBe(true)
  }
})

test('pone en pausa con el día real y lo enseña', async () => {
  const { enviadas } = abrir('/clientas/7', CON_PERFIL, {
    'PATCH /api/clientas/7/estado': {
      datos: { ...FICHA, ...CON_PERFIL, estado: 'pausada', estado_desde: '2026-10-05' },
    },
  })
  await pulsar('Poner en pausa')
  const dia = enVentana().getByLabelText('¿Qué día fue?')
  await userEvent.clear(dia)
  await userEvent.type(dia, '2026-10-05')
  await userEvent.click(enVentana().getByRole('button', { name: 'Poner en pausa' }))

  expect(await screen.findByText('Desde el 05/10/2026')).toBeTruthy()
  expect(enviadas()[0].datos).toEqual({ estado: 'pausada', fecha: '2026-10-05' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(boton('Volver a activa')).toBeTruthy()
})

test('si la API no acepta el cambio, la ventana sigue abierta con el motivo', async () => {
  const { enviadas } = abrir('/clientas/7', {}, {
    'PATCH /api/clientas/7/estado': { estado: 422, datos: { detail: 'La fecha no puede ser futura.' } },
  })
  await pulsar('Marcar como colocada')
  await userEvent.click(enVentana().getByRole('button', { name: 'Marcar como colocada' }))

  expect((await enVentana().findByRole('alert')).textContent).toBe('La fecha no puede ser futura.')
  expect(enviadas()[0].datos).toEqual({ estado: 'colocada' }) // hoy lo pone la API
})

test('deshace el último cambio después de confirmarlo', async () => {
  const { enviadas } = abrir('/clientas/7', { estado: 'colocada', estado_desde: '2026-10-05' }, {
    'POST /api/clientas/7/estado/deshacer': { datos: FICHA },
  })
  await pulsar('Deshacer el último cambio')
  expect(enviadas()).toEqual([])
  await userEvent.click(enVentana().getByRole('button', { name: 'Deshacer' }))

  expect(await screen.findByRole('button', { name: 'Poner en pausa' })).toBeTruthy()
  expect(enviadas()[0].datos).toEqual({ estado: 'colocada' })
  expect(screen.queryByRole('button', { name: 'Deshacer el último cambio' })).toBeNull()
})

test('si no se puede deshacer, dice por qué', async () => {
  abrir('/clientas/7', { estado: 'pausada' }, {
    'POST /api/clientas/7/estado/deshacer': { estado: 409, datos: { detail: 'No está pausada.' } },
  })
  await pulsar('Deshacer el último cambio')
  await userEvent.click(enVentana().getByRole('button', { name: 'Deshacer' }))
  expect((await screen.findByRole('alert')).textContent).toBe('No está pausada.')
})

const ACTIVO = {
  asignacion_id: 5,
  perfil: CON_PERFIL.perfil,
  pasos_hechos: 0,
  pasos_omitidos: 0,
  documentos: 0,
  documentos_pendientes: 0,
}

test('quita un perfil sin empezar y deja cambiar el programa y asignar otro', async () => {
  const { enviadas } = abrir('/clientas/7', CON_PERFIL, {
    'GET /api/clientas/7/perfil': { datos: ACTIVO },
    'POST /api/clientas/7/perfil/quitar': { datos: FICHA },
  })
  await pulsar('Quitar perfil')
  expect(await enVentana().findByText(/su recorrido se borrará/)).toBeTruthy()
  expect(enVentana().queryByText(/sin revisar/)).toBeNull()
  expect(enviadas()).toEqual([])
  await userEvent.click(enVentana().getByRole('button', { name: 'Quitar perfil' }))

  expect(await screen.findByRole('button', { name: 'Asignar perfil' })).toBeTruthy()
  expect(enviadas()[0].datos).toEqual({
    asignacion_id: 5,
    pasos_hechos: 0,
    pasos_omitidos: 0,
    documentos: 0,
  })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Quitar perfil' })).toBeNull()
  expect(screen.getByLabelText<HTMLSelectElement>('Programa').disabled).toBe(false)
})

test.each([
  [{ pasos_hechos: 3 }, 'Ya tiene 3 pasos hechos.', null],
  [{ pasos_omitidos: 1 }, 'Ya tiene 1 paso omitido.', null],
  [
    { pasos_hechos: 3, pasos_omitidos: 2, documentos: 1 },
    'Ya tiene 3 pasos hechos, 2 pasos omitidos y 1 documento entregado.',
    null,
  ],
  [
    { pasos_hechos: 1, documentos: 2, documentos_pendientes: 1 },
    'Ya tiene 1 paso hecho y 2 documentos entregados.',
    'Tiene 1 documento sin revisar. Mientras no tenga este perfil, no se podrá revisar.',
  ],
  [
    { documentos: 2, documentos_pendientes: 2 },
    'Ya tiene 2 documentos entregados.',
    'Tiene 2 documentos sin revisar. Mientras no tenga este perfil, no se podrán revisar.',
  ],
])('antes de quitarlo dice lo que ya ha hecho: %o', async (hecho, resumen, aviso) => {
  abrir('/clientas/7', CON_PERFIL, {
    'GET /api/clientas/7/perfil': { datos: { ...ACTIVO, ...hecho } },
  })
  await pulsar('Quitar perfil')
  const texto = (await enVentana().findByText(/Ya tiene/)).textContent
  expect(texto).toContain(resumen)
  expect(texto).toContain('Se conservarán')
  expect(enVentana().queryByText(/sin revisar/)?.textContent ?? null).toBe(aviso)
})

test.each([
  [409, 'Su recorrido ha cambiado.', 'Su recorrido ha cambiado.'],
  [500, '', 'No sabemos si se ha quitado. Recarga la página para comprobarlo.'],
])('si falla al quitarlo (%i), lo dice y no cambia la ficha', async (estado, detail, mensaje) => {
  abrir('/clientas/7', CON_PERFIL, {
    'GET /api/clientas/7/perfil': { datos: ACTIVO },
    'POST /api/clientas/7/perfil/quitar': { estado, datos: { detail } },
  })
  await pulsar('Quitar perfil')
  await enVentana().findByText(/se borrará/)
  await userEvent.click(enVentana().getByRole('button', { name: 'Quitar perfil' }))
  expect((await enVentana().findByRole('alert')).textContent).toBe(mensaje)
  await userEvent.click(enVentana().getByRole('button', { name: 'Cancelar' }))
  expect(screen.getByRole('link', { name: /Ver recorrido/ })).toBeTruthy()
})

test('si no se puede consultar su recorrido, no deja quitar el perfil', async () => {
  abrir('/clientas/7', CON_PERFIL, {
    'GET /api/clientas/7/perfil': { estado: 500, datos: {} },
  })
  await pulsar('Quitar perfil')
  expect((await enVentana().findByRole('alert')).textContent).toMatch(/No se ha podido consultar/)
  const quitar = enVentana().getByRole<HTMLButtonElement>('button', { name: 'Quitar perfil' })
  expect(quitar.disabled).toBe(true)
})

test.each([
  ['sin perfil', {}],
  ['colocada', { estado: 'colocada' as const }],
])('%s no sale el botón de quitar el perfil', async (_, ficha) => {
  abrir('/clientas/7', ficha)
  expect(await screen.findByRole('heading', { name: 'Ficha de Marina' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Quitar perfil' })).toBeNull()
})

test('la baja explica qué se borra y deja la ficha sin datos ni botones', async () => {
  const { enviadas } = abrir('/clientas/7', {}, {
    'POST /api/clientas/7/baja': {
      datos: { ...FICHA, estado: 'baja', nombre: null, apellidos: null, email: null },
    },
  })
  await pulsar('Dar de baja')
  const ventana = screen.getByRole('dialog', { name: '¿Dar de baja a Marina?' })
  expect(ventana.textContent).toContain('todos sus documentos')
  expect(ventana.textContent).toContain('No se puede deshacer.')

  await userEvent.click(enVentana().getByRole('button', { name: 'Cancelar' }))
  expect(enviadas()).toEqual([])

  await pulsar('Dar de baja')
  await userEvent.click(enVentana().getByRole('button', { name: 'Dar de baja' }))
  expect(await screen.findByRole('heading', { name: 'Clienta dada de baja' })).toBeTruthy()
  expect(screen.queryByLabelText('Nombre')).toBeNull()
  expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull()
})

test('mientras carga lo dice, y si falla también', async () => {
  abrir('/clientas/7', {}, { 'GET /api/equipo': { estado: 500 } })
  expect(screen.getByRole('status').textContent).toBe('Cargando…')
  expect((await screen.findByRole('alert')).textContent).toContain('No se ha podido cargar la ficha.')
})

test('una clienta que no existe lo dice', async () => {
  abrir('/clientas/7', {}, {
    'GET /api/clientas/7': { estado: 404, datos: { detail: 'No se encontró la clienta.' } },
  })
  expect((await screen.findByRole('alert')).textContent).toBe('No se encontró la clienta.')
})
