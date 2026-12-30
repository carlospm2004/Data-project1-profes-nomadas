// Datos inventados para los tests, con la forma que devuelve la API.

import { type Clienta, type Progreso, type Recorrido, type Tarea } from '../api/clientas.ts'
import { type FaseResumen } from '../api/fases.ts'
import { type Ficha } from '../api/fichas.ts'
import { type Metricas } from '../api/metricas.ts'
import { type Pregunta } from '../api/preguntas.ts'

export function tarea(estado: Tarea['estado'], id = 1): Tarea {
  return {
    id,
    nombre: `Tarea ${id}`,
    tipo: 'marcar',
    depende_de: 'profe',
    bloqueante: false,
    estado,
    fecha_inicio: null,
    fecha_fin: null,
    dias_en_curso: null,
    dias_esperados: null,
    bloqueada_por: null,
    documento: null,
    material: null,
    preguntas: [],
  }
}

/** Recorrido a medias: la primera fase, hecha; la segunda, por la mitad; la tercera, sin empezar. */
export const RECORRIDO: Recorrido = {
  nombre: 'Marina',
  apellidos: 'Prueba',
  programa: 'crèche',
  origen: 'España',
  destino: 'Irlanda',
  perfil: 'Crèche · España → Irlanda',
  fecha_inicio: '2026-09-01',
  fecha_fin: null,
  fases: [
    { id: 1, nombre: 'Punto de partida', orden: 1, tareas: [tarea('hecha', 1)] },
    { id: 2, nombre: 'CV y carta', orden: 2, tareas: [tarea('hecha', 2), tarea('en_curso', 3)] },
    { id: 3, nombre: 'Llegada', orden: 3, tareas: [tarea('pendiente', 4)] },
  ],
}

/** El progreso de RECORRIDO: su paso actual lleva 60 días de los 30 previstos. */
export const PROGRESO: Progreso = {
  estado: 'activa',
  pasos_hechos: 2,
  pasos_total: 4,
  pasos_en_curso: [
    {
      tarea_id: 3,
      nombre: 'Tarea 3',
      depende_de: 'externo',
      dias: 60,
      dias_esperados: 30,
      dias_retraso: 30,
      por_revisar: false,
    },
  ],
  ritmo: {
    resultado: 'empujon',
    tramo: {
      desde: 'Primer contacto',
      hasta: 'Primera entrevista',
      dias: 74,
      normal: { dias_p25: 14, dias_p75: 40.4, dias_p90: 60 },
    },
  },
  avisos: [],
}

export const CLIENTA: Clienta = {
  id: 7,
  nombre: 'Marina',
  apellidos: 'Prueba',
  estado: 'activa',
  programa: 'crèche',
  destino: 'Irlanda',
  responsable: 'Carles',
  perfil: null,
  avance: {
    pasos_hechos: 0,
    pasos_total: 0,
    pasos_en_curso: [],
    ritmo: { resultado: 'sin-datos', tramo: null },
  },
}

export const FASE: FaseResumen = {
  id: 3,
  nombre: 'CV y carta',
  descripcion: null,
  pais_id: null,
  pais: null,
  total_pasos: 4,
  total_perfiles: 0,
}

export const FICHA: Ficha = {
  id: 7,
  nombre: 'Marina',
  apellidos: 'Prueba',
  email: 'marina@example.com',
  telefono: null,
  estado: 'activa',
  estado_desde: '2026-09-01',
  programa_id: 1,
  programa: 'crèche',
  pais_origen_id: 3,
  origen: 'España',
  pais_destino_id: 1,
  destino: 'Irlanda',
  responsable_id: 2,
  responsable: 'Carles',
  nivel_ingles: null,
  titulacion: null,
  objetivo: null,
  fecha_alta: '2026-09-01',
  fecha_prevista_salida: null,
  perfil: null,
}

export const PREGUNTA: Pregunta = {
  id: 1,
  pregunta: '¿Cuánto dura el proceso?',
  respuesta: 'En crèche suele ser más corto.',
  activa: true,
  paso_id: null,
  paso: null,
  fase: null,
  paso_retirado: false,
  orden: 1,
}

/** Una clienta necesita un empujón y tiene dos pasos con retraso a la vez. */
export const METRICAS: Metricas = {
  clientas: 9,
  hoy: {
    necesitan_empujon: [{ cliente_id: 7, nombre: 'Marina Prueba' }],
    pasos_con_retraso: [
      { cliente_id: 7, nombre: 'Marina Prueba', tarea_id: 3, paso: 'Entrevista', dias_retraso: 30 },
      { cliente_id: 7, nombre: 'Marina Prueba', tarea_id: 4, paso: 'Busca piso', dias_retraso: 2 },
    ],
    documentos_por_revisar: 1,
    dias_en_revisar: { dias: 2.5, muestras: 6 },
    espera: { profe: 3, equipo: 1, externo: 2 },
  },
  proceso: {
    por_estado: { activa: 5, pausada: 1, colocada: 2, baja: 1 },
    por_ritmo: { bien: 2, lento: 1, empujon: 1, con_datos: 4, sin_datos: 1 },
    por_fase: [
      { fase_id: 1, fase: 'CV y carta', clientas: 4 },
      { fase_id: 2, fase: 'Mudanza a Irlanda', clientas: 1 },
    ],
    sin_perfil: 1,
    avance_por_perfil: [
      { id: 1, nombre: 'Crèche · España → Irlanda', porcentaje: 33.3, clientas: 5 },
      { id: 2, nombre: 'Primaria · España → Noruega', porcentaje: null, clientas: 1 },
    ],
    avance_por_fase: [{ id: 1, nombre: 'CV y carta', porcentaje: 50, clientas: 5 }],
    atascos: [
      { paso_id: 1, paso: 'Entrevista', fase: 'CV y carta', en_curso: 2, con_retraso: 1 },
      { paso_id: 2, paso: 'Busca piso', fase: 'Mudanza a Irlanda', en_curso: 1, con_retraso: 1 },
    ],
    tiempo_por_paso: [
      {
        paso_id: 1,
        paso: 'Subir tu CV',
        fase: 'CV y carta',
        dias_esperados: 7,
        mediana: 12.5,
        p75: 14,
        p90: 16.4,
        muestras: 6,
      },
      {
        paso_id: 2,
        paso: 'Busca piso',
        fase: 'Mudanza a Irlanda',
        dias_esperados: 30,
        mediana: null,
        p75: null,
        p90: null,
        muestras: 2,
      },
    ],
  },
  resultados: {
    colocadas: [
      { meses: 3, clientas: 8, colocadas: 2, porcentaje: 25 },
      { meses: 6, clientas: 6, colocadas: 2, porcentaje: 33.3 },
      { meses: 12, clientas: 1, colocadas: 1, porcentaje: null },
    ],
    como_terminan: {
      clientas: 3,
      terminan: 2,
      abandonan: 1,
      porcentaje_terminan: null,
      porcentaje_abandonan: null,
    },
    abandonos: {
      dias_hasta_la_baja: { dias: null, muestras: 1 },
      pasos: [{ paso_id: 1, paso: 'Subir tu CV', fase: 'CV y carta', clientas: 1 }],
    },
    dias_hasta_colocarse: { dias: 250, muestras: 5 },
  },
}
