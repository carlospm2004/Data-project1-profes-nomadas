// Cómo se escriben los datos en pantalla (DESIGN.md, sección 8).

/** "2026-12-20" → "20/12/2026". */
export function fecha(valor: string): string {
  return valor.split('-').reverse().join('/')
}

/** Los programas se guardan en minúscula: "crèche" → "Crèche". */
export function conMayuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** "1 día", "5 días". */
export function contarDias(dias: number): string {
  return dias === 1 ? '1 día' : `${dias} días`
}

/** "1 paso hecho", "3 pasos hechos". */
export function contar(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`
}

/** "3 pasos hechos y 1 documento entregado". Vacío si no ha hecho nada. */
export function contarHecho({ pasos_hechos: pasos, documentos }: Hecho): string {
  return [
    pasos > 0 && contar(pasos, 'paso hecho', 'pasos hechos'),
    documentos > 0 && contar(documentos, 'documento entregado', 'documentos entregados'),
  ]
    .filter(Boolean)
    .join(' y ')
}

type Hecho = { pasos_hechos: number; documentos: number }

/** Hoy no se envía: lo pone la API, que cambia de día un poco más tarde que nosotras. */
export function siNoEsHoy(dia: string): string | undefined {
  return dia === hoy() ? undefined : dia
}

/** El día de hoy en este ordenador, como lo espera un campo de fecha: "2026-12-20". */
export function hoy(): string {
  const dia = new Date()
  const dosCifras = (n: number) => String(n).padStart(2, '0')
  return `${dia.getFullYear()}-${dosCifras(dia.getMonth() + 1)}-${dosCifras(dia.getDate())}`
}
