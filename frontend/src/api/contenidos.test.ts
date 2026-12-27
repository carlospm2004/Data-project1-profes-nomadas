import { expect, test } from 'vitest'
import { type Contenido, detalle } from './contenidos.ts'

const CONTENIDO: Contenido = {
  id: 1,
  tipo: 'documento',
  titulo: 'Contenido de prueba',
  url_externa: null,
  tipo_mime: null,
  tamano_bytes: null,
  duracion_seg: null,
  fecha_subida: '2026-12-01',
  tiene_fichero: true,
  pasos: 0,
}

test.each([
  ['un vídeo, sus minutos', { duracion_seg: 610, tamano_bytes: 65_000_000 }, '10 min'],
  ['un vídeo de segundos, un minuto', { duracion_seg: 8 }, '1 min'],
  ['un documento, su tamaño', { tamano_bytes: 35 * 1024 }, '35 KB'],
  ['un enlace, su web', { url_externa: 'https://www.ejemplo.ie/guia?a=1' }, 'ejemplo.ie'],
  ['un enlace mal escrito, tal cual', { url_externa: 'ejemplo' }, 'ejemplo'],
])('el listado enseña de %s', (_, datos, texto) => {
  expect(detalle({ ...CONTENIDO, ...datos })).toBe(texto)
})
