// Petición común a la API: devuelve el JSON o lanza ErrorApi con el mensaje del backend.

/** Error de la API con el mensaje que devuelve en "detail". */
export class ErrorApi extends Error {
  readonly estado: number

  constructor(estado: number, mensaje: string) {
    super(mensaje)
    this.estado = estado
  }
}

export async function pedir<T>(url: string, opciones?: RequestInit): Promise<T> {
  const respuesta = await fetch(url, opciones)
  if (respuesta.ok) {
    return (respuesta.status === 204 ? undefined : await respuesta.json()) as T
  }
  // FastAPI devuelve "detail" como texto en nuestros errores, o como lista
  // cuando falla la validación de los campos.
  let mensaje = `Error ${respuesta.status}`
  try {
    const { detail } = await respuesta.json()
    if (typeof detail === 'string') mensaje = detail
    else if (Array.isArray(detail)) mensaje = 'Revisa los campos del formulario.'
  } catch {
    // La respuesta no era JSON (por ejemplo, un error de nginx).
  }
  throw new ErrorApi(respuesta.status, mensaje)
}
