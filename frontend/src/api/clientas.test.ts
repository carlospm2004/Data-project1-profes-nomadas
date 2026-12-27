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

test('las fases que van a la vez que la actual también son actuales, si no están terminadas', () => {
  const [a, b, c, d] = [
    { ...fase(tarea('en_curso')), id: 1 },
    { ...fase(tarea('hecha')), id: 2 },
    { ...fase(tarea('en_curso')), id: 3 },
    { ...fase(tarea('pendiente')), id: 4, orden: 2 },
  ]
  expect(avance({ fases: [a, b, c, d] }).actuales).toEqual([a, c])
  // Sin orden, la fase ya no está en el perfil: no va a la vez que ninguna
  const sueltas = [{ ...a, orden: null }, { ...c, orden: null }]
  expect(avance({ fases: sueltas }).actuales).toEqual([sueltas[0]])
})

test('un recorrido terminado, o sin fases, no tiene fase actual', () => {
  expect(avance({ fases: [fase(tarea('hecha'))] }).faseActual).toBeNull()
  expect(avance({ fases: [] })).toEqual({ hechas: 0, total: 0, faseActual: null, actuales: [], partes: [] })
})
