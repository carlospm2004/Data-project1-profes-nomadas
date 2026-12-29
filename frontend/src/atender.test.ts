import { expect, test } from 'vitest'
import { type Clienta, type PasoEnCurso, type Ritmo } from './api/clientas.ts'
import { aQuienAtender, motivoDe, pasoPrincipal } from './atender.ts'
import { CLIENTA, PROGRESO } from './pruebas/datos.ts'

const [PASO] = PROGRESO.pasos_en_curso
const paso = (retraso: number | null, otros: Partial<PasoEnCurso> = {}): PasoEnCurso => ({
  ...PASO,
  dias_retraso: retraso,
  ...otros,
})

function clienta(id: number, ritmo: Ritmo['resultado'], pasos: PasoEnCurso[], otros: Partial<Clienta> = {}): Clienta {
  return {
    ...CLIENTA,
    id,
    perfil: 'Crèche',
    avance: { ...CLIENTA.avance, pasos_en_curso: pasos, ritmo: { resultado: ritmo, tramo: null } },
    ...otros,
  }
}

test('primero las que necesitan algo hoy, de más a menos urgente, y al final las que solo van lentas', () => {
  const casos = aQuienAtender([
    clienta(1, 'lento', [paso(0)]),
    clienta(2, 'sin-datos', [], { perfil: null }),
    clienta(3, 'bien', [paso(5)]),
    clienta(4, 'lento', [paso(40)]),
    clienta(5, 'empujon', [paso(0)]),
    clienta(6, 'empujon', [paso(10)]),
    clienta(7, 'bien', [paso(0)]),
  ])

  expect(casos.map(({ clienta: { id }, motivo }) => [id, motivo])).toEqual([
    [6, 'empujon'],
    [5, 'empujon'],
    [4, 'retraso'],
    [3, 'retraso'],
    [2, 'sin-perfil'],
    [1, 'lento'],
  ])
})

test('si ya entregó el documento, el retraso no es suyo', () => {
  expect(motivoDe(clienta(1, 'bien', [paso(5, { por_revisar: true })]))).toBeNull()
})

test.each([
  ['pausada', 'sin-perfil'],
  ['colocada', null],
  ['baja', null],
] as const)('sin perfil y %s: %s', (estado, motivo) => {
  const una = clienta(1, 'bien', [], { estado, perfil: null })
  expect(motivoDe({ ...una, avance: { ...una.avance, ritmo: null } })).toBe(motivo)
})

test('con varios pasos a la vez se enseña el que más retraso lleva, o el primero', () => {
  const pasos = [
    paso(0, { tarea_id: 1 }),
    paso(3, { tarea_id: 2 }),
    paso(9, { tarea_id: 3 }),
    paso(50, { tarea_id: 4, por_revisar: true }),
  ]
  expect(pasoPrincipal(clienta(1, 'bien', pasos))?.tarea_id).toBe(3)
  expect(pasoPrincipal(clienta(1, 'bien', [pasos[0], pasos[3]]))?.tarea_id).toBe(1)
  expect(pasoPrincipal(clienta(1, 'bien', []))).toBeUndefined()
})
