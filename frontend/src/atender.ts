// A quién atender hoy: qué clientas salen en el resumen y en qué orden.

import { type Clienta, conRetraso, type PasoEnCurso } from './api/clientas.ts'

export type Motivo = 'empujon' | 'retraso' | 'sin-perfil' | 'lento'

/** Por qué hay que atenderla. Si hay varios motivos, el más urgente. */
export function motivoDe({ estado, perfil, avance }: Clienta): Motivo | null {
  if (avance.ritmo?.resultado === 'empujon') return 'empujon'
  if (avance.pasos_en_curso.some(conRetraso)) return 'retraso'
  if (!perfil && (estado === 'activa' || estado === 'pausada')) return 'sin-perfil'
  return avance.ritmo?.resultado === 'lento' ? 'lento' : null
}

const retraso = (paso: PasoEnCurso) => (conRetraso(paso) ? paso.dias_retraso! : 0)

/** El paso que se enseña: el que más retraso lleva o, si no hay retrasos, el primero. */
export const pasoPrincipal = ({ avance }: Clienta): PasoEnCurso | undefined =>
  avance.pasos_en_curso.toSorted((a, b) => retraso(b) - retraso(a))[0]

const ORDEN: Motivo[] = ['empujon', 'retraso', 'sin-perfil', 'lento']

/** Primero las que necesitan algo hoy; al final, las que solo van lentas. */
export function aQuienAtender(clientas: Clienta[]): { clienta: Clienta; motivo: Motivo }[] {
  const dias = (clienta: Clienta) => {
    const paso = pasoPrincipal(clienta)
    return paso ? retraso(paso) : 0
  }
  return clientas
    .flatMap((clienta) => {
      const motivo = motivoDe(clienta)
      return motivo ? [{ clienta, motivo }] : []
    })
    .sort(
      (a, b) =>
        ORDEN.indexOf(a.motivo) - ORDEN.indexOf(b.motivo) || dias(b.clienta) - dias(a.clienta),
    )
}
