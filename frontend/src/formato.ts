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
