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
