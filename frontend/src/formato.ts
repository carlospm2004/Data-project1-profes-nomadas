// Cómo se escriben los datos en pantalla (DESIGN.md, sección 8).

/** "2026-12-20" → "20/12/2026". */
export function fecha(valor: string): string {
  return valor.split('-').reverse().join('/')
}

/** El día, aquí, de una fecha con hora de la API: "2026-12-20T23:30:00Z" → "21/12/2026". */
export function diaDe(momento: string): string {
  return new Date(momento).toLocaleDateString('es', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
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

type Hecho = { pasos_hechos: number; pasos_omitidos: number; documentos: number }

/** "3 pasos hechos, 1 paso omitido y 1 documento entregado". Vacío si no hay nada. */
export function contarHecho({ pasos_hechos, pasos_omitidos, documentos }: Hecho): string {
  const partes = [
    pasos_hechos > 0 && contar(pasos_hechos, 'paso hecho', 'pasos hechos'),
    pasos_omitidos > 0 && contar(pasos_omitidos, 'paso omitido', 'pasos omitidos'),
    documentos > 0 && contar(documentos, 'documento entregado', 'documentos entregados'),
  ].filter(Boolean)
  const ultima = partes.pop() || ''
  return partes.length > 0 ? `${partes.join(', ')} y ${ultima}` : ultima
}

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

/** Cuánto hace, en días de este ordenador: "Hoy", "Hace 1 día", "Hace 3 días". */
export function haceCuanto(momento: string): string {
  const aMedianoche = (dia: Date) => new Date(dia).setHours(0, 0, 0, 0)
  // Se redondea porque el día del cambio de hora no dura 24 horas
  const dias = Math.round((aMedianoche(new Date()) - aMedianoche(new Date(momento))) / 86_400_000)
  return dias <= 0 ? 'Hoy' : `Hace ${contarDias(dias)}`
}

/** "12,5 d", para una tabla. */
export function enDias(dias: number): string {
  return `${dias.toLocaleString('es')} d`
}

/** "33 %", sin decimales. */
export function enPorcentaje(valor: number): string {
  return `${Math.round(valor)} %`
}
