import { expect, test } from 'vitest'
import { RECORRIDO, tarea } from '../pruebas/datos.ts'
import { avance } from './clientas.ts'

const fase = (...tareas: ReturnType<typeof tarea>[]) => ({ id: 1, nombre: 'Fase', orden: 1, tareas })

test('un recorrido a medias está en la primera fase sin terminar', () => {
  const { hechas, total, faseActual, partes } = avance(RECORRIDO)

  expect([hechas, total]).toEqual([2, 4])
  expect(faseActual?.posicion).toBe(2)
  expect(faseActual?.fase.nombre).toBe('CV y carta')
  expect(partes).toEqual([1, 0.5, 0])
})

test('una tarea omitida no cuenta, pero no deja la fase a medias', () => {
  const { hechas, total, faseActual, partes } = avance({
    fases: [fase(tarea('hecha'), tarea('omitida')), fase(tarea('pendiente'))],
  })

  expect([hechas, total]).toEqual([1, 2])
  expect(faseActual?.posicion).toBe(2)
  expect(partes).toEqual([1, 0])
})

test('un recorrido terminado, o sin fases, no tiene fase actual', () => {
  expect(avance({ fases: [fase(tarea('hecha'))] }).faseActual).toBeNull()
  expect(avance({ fases: [] })).toEqual({ hechas: 0, total: 0, faseActual: null, partes: [] })
})
