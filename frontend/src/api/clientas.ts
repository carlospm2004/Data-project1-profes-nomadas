import { pedir } from './peticiones.ts'

export interface Clienta {
  id: number
  nombre: string | null
  apellidos: string | null
  estado: 'activa' | 'pausada' | 'colocada' | 'baja'
  programa: string
  destino: string
  perfil: string | null
}

export function listarClientas() {
  return pedir<Clienta[]>('/api/clientas')
}
