import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import BarraProgreso from './BarraProgreso.tsx'
import { EtiquetaEstado } from './Etiqueta.tsx'
import { Aviso, Cargando, MensajeError, SinDatos } from './Mensajes.tsx'
import Semaforo from './Semaforo.tsx'
import Tabla from './Tabla.tsx'

test('la tabla tiene nombre, y la columna de los botones también', () => {
  render(
    <Tabla nombre="Listado de fases" columnas={['Fase', '']}>
      <tr>
        <td>CV y carta</td>
        <td>Ver</td>
      </tr>
    </Tabla>,
  )

  expect(screen.getByRole('table', { name: 'Listado de fases' })).toBeTruthy()
  expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Fase', 'Acciones'])
  expect(screen.getByRole('cell', { name: 'CV y carta' })).toBeTruthy()
})

test.each([
  ['activa', 'Activa', 'verde'],
  ['pausada', 'En pausa', 'amarilla'],
  ['colocada', 'Colocada', 'lila'],
  ['baja', 'Baja', 'crema'],
] as const)('la etiqueta de una clienta %s', (estado, texto, color) => {
  render(<EtiquetaEstado estado={estado} />)

  expect(screen.getByText(texto).classList.contains(color)).toBe(true)
})

test.each([
  ['bien', 'Va bien'],
  ['lento', 'Va lento'],
  ['empujon', 'Necesita un empujón'],
  ['sin-datos', 'Sin datos todavía'],
] as const)('el semáforo %s se lee sin depender del color', (ritmo, texto) => {
  render(<Semaforo ritmo={ritmo} />)

  expect(screen.getByText(texto).classList.contains(ritmo)).toBe(true)
})

test('la barra de progreso llena cada tramo según su parte', () => {
  const { container } = render(<BarraProgreso partes={[1, 0.5, 0]} />)

  const tramos = [...container.querySelectorAll('i')].map((tramo) => tramo.style.width)
  expect(tramos).toEqual(['100%', '50%', '0%'])
})

test('los lectores de pantalla anuncian la carga y los errores', () => {
  render(
    <>
      <Cargando />
      <MensajeError>No se ha podido cargar.</MensajeError>
      <SinDatos>Todavía no hay fases.</SinDatos>
      <Aviso>Se usa en 4 perfiles.</Aviso>
    </>,
  )

  expect(screen.getByRole('status').textContent).toBe('Cargando…')
  expect(screen.getByRole('alert').textContent).toBe('No se ha podido cargar.')
  expect(screen.getByText('Todavía no hay fases.')).toBeTruthy()
  expect(screen.getByText('Se usa en 4 perfiles.')).toBeTruthy()
})
