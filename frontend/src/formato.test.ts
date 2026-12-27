import { expect, test } from 'vitest'
import { conMayuscula, contarDias, fecha } from './formato.ts'

test('escribe las fechas, los programas y los días como en el DESIGN.md', () => {
  expect(fecha('2026-12-20')).toBe('20/12/2026')
  expect(conMayuscula('crèche')).toBe('Crèche')
  expect([contarDias(0), contarDias(1), contarDias(5)]).toEqual(['0 días', '1 día', '5 días'])
})
