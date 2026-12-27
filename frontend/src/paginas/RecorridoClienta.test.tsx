import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, test } from 'vitest'
import { simularApi } from '../pruebas/api.ts'
import { RECORRIDO, tarea } from '../pruebas/datos.ts'
import RecorridoClienta from './RecorridoClienta.tsx'

test('una tarea omitida no enseña la fecha en que empezó', async () => {
  const omitida = { ...tarea('omitida', 1), fecha_inicio: '2026-09-01' }
  const enCurso = { ...tarea('en_curso', 2), fecha_inicio: '2026-09-05', dias_en_curso: 3 }
  const fases = [{ id: 1, nombre: 'Punto de partida', orden: 1, tareas: [omitida, enCurso] }]
  simularApi({ 'GET /api/clientas/7/recorrido': { datos: { ...RECORRIDO, fases } } })

  render(
    <MemoryRouter initialEntries={['/clientas/7/recorrido']}>
      <Routes>
        <Route path="/clientas/:id/recorrido" element={<RecorridoClienta />} />
      </Routes>
    </MemoryRouter>,
  )

  expect(await screen.findByText('Omitida')).toBeTruthy()
  expect(screen.getByText('En curso · 3 días · Desde el 05/09/2026')).toBeTruthy()
})
