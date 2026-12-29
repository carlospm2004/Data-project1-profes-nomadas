import { vi } from 'vitest'

type Respuesta = { estado?: number; datos?: unknown; cabeceras?: Record<string, string>; espera?: Promise<void> }

function leerCuerpo(cuerpo: RequestInit['body']): unknown {
  if (typeof cuerpo === 'string') return JSON.parse(cuerpo)
  return cuerpo instanceof FormData ? Object.fromEntries(cuerpo) : undefined
}

/**
 * Sustituye la API en un test. Cada clave es "MÉTODO dirección" y su valor, la respuesta:
 *
 *   simularApi({ 'GET /api/fases': { datos: [] }, 'DELETE /api/fases/1': { estado: 204 } })
 *
 * Una petición que no esté en la lista responde 500. Devuelve las peticiones recibidas.
 */
export function simularApi(respuestas: Record<string, Respuesta>) {
  const peticiones: { peticion: string; datos?: unknown }[] = []
  vi.stubGlobal('fetch', async (url: string, opciones: RequestInit = {}) => {
    const peticion = `${opciones.method ?? 'GET'} ${url}`
    peticiones.push({ peticion, datos: leerCuerpo(opciones.body) })
    const { estado = 200, datos, cabeceras, espera }: Respuesta = respuestas[peticion] ?? {
      estado: 500,
      datos: { detail: `Falta en simularApi: ${peticion}` },
    }
    await espera // para ver qué pasa mientras no llega
    return new Response(datos === undefined ? null : JSON.stringify(datos), {
      status: estado,
      headers: cabeceras,
    })
  })
  return peticiones
}
