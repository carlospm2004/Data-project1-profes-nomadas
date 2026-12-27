const TEXTO = {
  bien: 'Va bien',
  lento: 'Va lento',
  empujon: 'Necesita un empujón',
  'sin-datos': 'Sin datos todavía',
}

/** Cómo va una clienta comparada con lo normal (DESIGN.md, sección 7). */
function Semaforo({ ritmo }: { ritmo: keyof typeof TEXTO }) {
  return <span className={`semaforo ${ritmo}`}>{TEXTO[ritmo]}</span>
}

export default Semaforo
