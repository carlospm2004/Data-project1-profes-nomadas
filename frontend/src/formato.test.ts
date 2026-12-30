import { expect, test } from 'vitest'
import { conMayuscula, contarDias, enDias, enPorcentaje, fecha, haceCuanto } from './formato.ts'

test('escribe las fechas, los programas y los días como en el DESIGN.md', () => {
  expect(fecha('2026-12-20')).toBe('20/12/2026')
  expect(conMayuscula('crèche')).toBe('Crèche')
  expect([contarDias(0), contarDias(1), contarDias(5)]).toEqual(['0 días', '1 día', '5 días'])
})

test('dice cuántos días hace de un momento, contando los días del calendario', () => {
  const hace = (dias: number) => {
    const momento = new Date()
    momento.setDate(momento.getDate() - dias)
    momento.setHours(23, 59)
    return haceCuanto(momento.toISOString())
  }
  expect([hace(0), hace(1), hace(3)]).toEqual(['Hoy', 'Hace 1 día', 'Hace 3 días'])
})

test('escribe los tiempos y los porcentajes de las tablas', () => {
  expect([enDias(9), enDias(12.5), enPorcentaje(33.3)]).toEqual(['9 d', '12,5 d', '33 %'])
})
