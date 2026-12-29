/** Dibujo de cada icono, en una cuadrícula de 24 × 24. Para añadir uno, basta con una línea aquí. */
const DIBUJOS = {
  // Menús
  resumen:
    'M3 4a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z M14 4q0-1 1-1h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1z M3 15q0-1 1-1h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1z M14 15q0-1 1-1h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1z',
  clientas:
    'M13.5 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0zM2.5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1m0-16a4 4 0 0 1 0 8m2 2.5a5 5 0 0 1 3 4.5v1',
  metricas: 'M4 3v16a1 1 0 0 0 1 1h16M9 15V9m5 6V4m5 11v-4',
  perfiles:
    'M4 4.5h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM10.5 10a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 1 1 4.5 0M5 16q3-4.5 6.5 0M15 10h4m-4 4h3',
  proceso:
    'M7 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM22 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM7 6h9.5a3 3 0 0 1 0 6h-9a3 3 0 0 0 0 6H17',
  contenidos: 'M3 4v16M7 4v16m4-16v16m4-15 2-.4 4 14.8-2 .6z',
  paises: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c5 4.5 5 15.5 0 20-5-4.5-5-15.5 0-20Z',
  inicio: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z',
  aula: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  papeles: 'M5 4a2 2 0 0 1 2-2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z M14 2v5h5M9 12h6m-6 4h5',
  dudas:
    'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9.1 9a3 3 0 1 1 4.4 2.8c-1.3.7-1.5 1-1.5 2M12 17h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',

  // Acciones
  ojo: 'M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0z',
  ocultar:
    'M3 3l18 18M6 6q-3 2-4 6 7 10 15 6M10 5q7-2 12 7l-2 3M10 10q-2 5 4 4',
  mas: 'M12 4v16M4 12h16',
  editar: 'M16 4l4 4M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z',
  cerrar: 'm6 6 12 12M6 18 18 6',
  ir: 'M4 12h16m-7-7 7 7-7 7',
  volver: 'M20 12H4m7-7-7 7 7 7',
  siguiente: 'm9 6 6 6-6 6',
  salir: 'M5 19 19 5M7 5h12v12',
  abajo: 'M6 9l6 6 6-6',
  arriba: 'M6 15l6-6 6 6',
  pausa: 'M8 5v14m8-14v14',
  buscar: 'M18 11a7 7 0 1 1-14 0 7 7 0 1 1 14 0zM16 16l5 5',
  limpiar: 'M4 4v5h5M4.5 9a8.5 8.5 0 1 1-1 5',

  // Avisos, tipos de paso y tipos de contenido
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5m0-9h.01',
  reloj: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6.5V12l3.5 2',
  candado: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  hecho: 'M4 13l5 5L20 6',
  marcar: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7.5 12l3 3 6-6',
  subir: 'M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4M12 16V3m-5 5 5-5 5 5',
  video: 'M4 5h16v14H4zM10 9l5 3-5 3z',
  enlace: 'M10 14l4-4M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2',
}

export type NombreIcono = keyof typeof DIBUJOS

/** Icono de línea, del color del texto. Es decorativo: siempre va con un texto. */
function Icono({ nombre }: { nombre: NombreIcono }) {
  return (
    <svg className="icono-linea" viewBox="0 0 24 24" aria-hidden="true">
      <path d={DIBUJOS[nombre]} />
    </svg>
  )
}

export default Icono
