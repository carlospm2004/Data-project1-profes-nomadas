import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import { type DependeDe } from '../api/fases.ts'
import {
  type Atasco,
  type AvanceMedio,
  type Metricas as Datos,
  type Mediana,
  type TiempoPorPaso,
} from '../api/metricas.ts'
import { contarClientas } from '../api/paises.ts'
import BarraFila from '../componentes/BarraFila.tsx'
import ClientasPorFase from '../componentes/ClientasPorFase.tsx'
import Filtros from '../componentes/Filtros.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import Semaforo from '../componentes/Semaforo.tsx'
import { contar, contarDias, enDias, enPorcentaje } from '../formato.ts'
import './Metricas.css'
import { useMetricas } from './useMetricas.ts'

function Metricas() {
  const {
    filtros, cambiar, limpiar, datos, verClientas, desplegables,
    catalogos, errorCatalogos, reintentarCatalogos, faltaSeleccion,
    error, actualizando, sinFiltros,
  } = useMetricas()

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Métricas</h1>
          <p>Consulta el ritmo, el avance y los pasos que más se retrasan.</p>
        </div>
      </header>

      {catalogos && (
        <Filtros filtros={filtros} cambiar={cambiar} limpiar={limpiar} desplegables={desplegables}>
          {datos ? contarClientas(datos.clientas) : ''}
        </Filtros>
      )}

      {errorCatalogos && (
        <MensajeError>
          <p>No se han podido cargar los filtros. Vuelve a intentarlo.</p>
          <button type="button" className="boton-secundario" onClick={reintentarCatalogos}>
            Reintentar filtros
          </button>
        </MensajeError>
      )}
      {faltaSeleccion && (
        <MensajeError>
          Uno de los filtros seleccionados ya no está disponible. Cámbialo o limpia los filtros.
        </MensajeError>
      )}
      {catalogos && !faltaSeleccion && error && (
        <MensajeError>
          No se han podido cargar las métricas. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {!errorCatalogos && !faltaSeleccion && (!catalogos || (!error && !datos)) && (
        <Cargando>{actualizando ? 'Actualizando las métricas…' : 'Cargando las métricas…'}</Cargando>
      )}
      {datos?.clientas === 0 && (
        <SinDatos>
          {sinFiltros
            ? 'Todavía no hay clientas.'
            : 'No hay clientas con estos filtros. Prueba a cambiarlos o límpialos.'}
        </SinDatos>
      )}
      {datos && datos.clientas > 0 && <Bloques datos={datos} verClientas={verClientas} />}
    </div>
  )
}

type VerClientas = (filtro: Record<string, string>) => string

function Bloques({ datos, verClientas }: { datos: Datos; verClientas: VerClientas }) {
  const { hoy, proceso, resultados } = datos
  const { por_estado: estado } = proceso
  const numeros = [
    ['activa', 'Activas'],
    ['pausada', 'En pausa'],
    ['colocada', 'Colocadas'],
    ['baja', 'Bajas'],
  ] as const
  return (
    <>
      <section className="numeros" aria-label="Clientas por estado">
        {numeros.map(([clave, texto]) => (
          <Link key={clave} to={verClientas({ estado: clave })}>
            <strong>{estado[clave]}</strong> {texto}
            <Icono nombre="salir" />
          </Link>
        ))}
      </section>
      <div className="rejilla igualada">
        <Ritmo ritmo={proceso.por_ritmo} verClientas={verClientas} />
        <Avances titulo="Avance medio por perfil" avances={proceso.avance_por_perfil} />
        <Atascos atascos={proceso.atascos} verRetrasos={verClientas({ retraso: 'si' })} />
        <Espera hoy={hoy} />
      </div>
      <Tiempos tiempos={proceso.tiempo_por_paso} />
      <div className="rejilla igualada">
        <ClientasPorFase proceso={proceso} />
        <Avances titulo="Avance medio por fase" avances={proceso.avance_por_fase} />
        <Final resultados={resultados} />
        <Colocadas colocadas={resultados.colocadas} />
      </div>
      <Abandonos abandonos={resultados.abandonos} />
    </>
  )
}

type PropsBloque = { titulo: string; children: ReactNode }

function Bloque({ titulo, children }: PropsBloque) {
  return (
    <section className="tarjeta bloque">
      <h2>{titulo}</h2>
      {children}
    </section>
  )
}

const RITMOS = [
  ['bien', 'verde'],
  ['lento', 'naranja'],
  ['empujon', 'rojo'],
] as const

type PropsRitmo = { ritmo: Datos['proceso']['por_ritmo']; verClientas: VerClientas }

function Ritmo({ ritmo, verClientas }: PropsRitmo) {
  return (
    <Bloque titulo="Ritmo de las clientas">
      <ul className="barras">
        {RITMOS.map(([clave, color]) => (
          <BarraFila
            key={clave}
            nombre={
              <Link className="enlace-ritmo" to={verClientas({ ritmo: clave })}>
                <Semaforo ritmo={clave} />
              </Link>
            }
            parte={ritmo.con_datos > 0 ? ritmo[clave] / ritmo.con_datos : null}
            color={color}
          >
            {ritmo[clave]}
          </BarraFila>
        ))}
      </ul>
      <p className="nota bloque-pie">
        {contar(ritmo.con_datos, 'clienta activa', 'clientas activas')} con datos para comparar
        {ritmo.sin_datos > 0 && ` y ${ritmo.sin_datos} sin datos todavía`}.
      </p>
    </Bloque>
  )
}

const POCOS = 'Pocos datos'

function Avances({ titulo, avances }: { titulo: string; avances: AvanceMedio[] }) {
  return (
    <Bloque titulo={titulo}>
      {avances.length === 0 && <p className="nota">Todavía no hay recorridos en marcha.</p>}
      <ul className="barras">
        {avances.map(({ id, nombre, porcentaje, clientas }) => (
          <BarraFila
            key={id}
            nombre={nombre}
            nota={contarClientas(clientas)}
            parte={porcentaje === null ? null : porcentaje / 100}
          >
            {porcentaje === null ? POCOS : enPorcentaje(porcentaje)}
          </BarraFila>
        ))}
      </ul>
    </Bloque>
  )
}

/** Muestra las primeras filas y un botón para ver el resto. */
function usePlegado<T>(filas: T[], alPrincipio: number) {
  const [todas, setTodas] = useState(false)
  const boton = filas.length > alPrincipio && (
    <button type="button" className="enlace" aria-expanded={todas} onClick={() => setTodas(!todas)}>
      {todas ? 'Ver menos' : `Ver todos (${filas.length})`}
      <Icono nombre={todas ? 'arriba' : 'abajo'} />
    </button>
  )
  return { visibles: todas ? filas : filas.slice(0, alPrincipio), boton }
}

/** Tabla pequeña dentro de una tarjeta: la primera columna es texto y las demás, números. */
function TablaCifras({ nombre, columnas, children }: { nombre: string; columnas: string[]; children: ReactNode }) {
  return (
    <div className="tabla-cifras">
      <table className="tabla" aria-label={nombre}>
        <thead>
          <tr>
            {columnas.map((columna) => (
              <th key={columna} scope="col">
                {columna}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

function NombrePaso({ paso, fase, nota }: { paso: string; fase: string; nota?: string }) {
  return (
    <td>
      {paso}
      <p className="nota">{[fase, nota].filter(Boolean).join(' · ')}</p>
    </td>
  )
}

function Atascos({ atascos, verRetrasos }: { atascos: Atasco[]; verRetrasos: string }) {
  const { visibles, boton } = usePlegado(atascos, 6)
  const hayRetrasos = atascos.some((a) => a.con_retraso > 0)
  return (
    <Bloque titulo="Pasos con más retrasos">
      {atascos.length === 0 ? (
        <p className="nota">Ahora mismo no hay ningún paso en curso.</p>
      ) : (
        <TablaCifras nombre="Pasos con más retrasos" columnas={['Paso', 'Están ahora', 'Con retraso']}>
          {visibles.map((a) => (
            <tr key={a.paso_id}>
              <NombrePaso {...a} />
              <td>{a.en_curso}</td>
              <td className={a.con_retraso > 0 ? 'tarde' : undefined}>{a.con_retraso}</td>
            </tr>
          ))}
        </TablaCifras>
      )}
      {(boton || hayRetrasos) && (
        <div className="bloque-enlaces">
          {boton}
          {hayRetrasos && (
            <Link className="enlace" to={verRetrasos}>
              Ver las clientas con retraso <Icono nombre="ir" />
            </Link>
          )}
        </div>
      )}
    </Bloque>
  )
}

const QUIEN: [DependeDe, string][] = [
  ['profe', 'De la profe'],
  ['equipo', 'Del equipo'],
  ['externo', 'De un tercero'],
]

function Espera({ hoy }: { hoy: Datos['hoy'] }) {
  const total = hoy.espera.profe + hoy.espera.equipo + hoy.espera.externo
  return (
    <Bloque titulo="De quién depende lo que está en curso">
      <ul className="barras">
        {QUIEN.map(([clave, texto]) => (
          <BarraFila key={clave} nombre={texto} parte={total > 0 ? hoy.espera[clave] / total : null}>
            {hoy.espera[clave]}
          </BarraFila>
        ))}
      </ul>
      <p className="nota bloque-pie">
        {contar(total, 'paso en curso', 'pasos en curso')}. Los que tienen un documento por revisar
        cuentan como del equipo.
      </p>
      <Cifra
        texto="Lo que tardamos en revisar un documento"
        mediana={hoy.dias_en_revisar}
        cuantos={contar(hoy.dias_en_revisar.muestras, 'documento', 'documentos')}
      />
    </Bloque>
  )
}

/** Una mediana suelta, con cuántos casos incluye. */
function Cifra({ texto, mediana, cuantos }: { texto: string; mediana: Mediana; cuantos: string }) {
  return (
    <div className="cifra">
      <div>
        {texto}
        <p className="nota">Mediana de {cuantos}</p>
      </div>
      <strong>{mediana.dias === null ? POCOS : contarDias(mediana.dias).replace('.', ',')}</strong>
    </div>
  )
}

/** De entrada, solo los que tienen datos bastantes. Los demás, al pulsar «Ver todos». */
function Tiempos({ tiempos }: { tiempos: TiempoPorPaso[] }) {
  const conDatos = tiempos.filter((t) => t.mediana !== null)
  const { visibles, boton } = usePlegado(
    [...conDatos, ...tiempos.filter((t) => t.mediana === null)],
    conDatos.length,
  )
  return (
    <Bloque titulo="Tiempo por paso">
      <p className="nota">
        Lo que se tarda de verdad, sin contar las pausas. La mitad de las veces se tarda como mucho
        la mediana; 3 de cada 4, el p75; y 9 de cada 10, el p90.
      </p>
      {visibles.length === 0 ? (
        <p className="nota">
          {tiempos.length === 0
            ? 'Todavía no hay pasos hechos.'
            : 'Ningún paso se ha hecho todavía 5 veces, que es lo mínimo para dar un tiempo.'}
        </p>
      ) : (
        <TablaCifras
          nombre="Tiempo por paso"
          columnas={['Paso', 'Esperado', 'Mediana', 'p75', 'p90']}
        >
          {visibles.map((t) => (
            <tr key={t.paso_id}>
              <NombrePaso {...t} nota={`hecho ${contar(t.muestras, 'vez', 'veces')}`} />
              <td>{t.dias_esperados === null ? '—' : enDias(t.dias_esperados)}</td>
              {t.mediana === null ? (
                <td colSpan={3} className="gris">
                  {POCOS}
                </td>
              ) : (
                <>
                  <Real dias={t.mediana} esperados={t.dias_esperados} />
                  <td>{enDias(t.p75!)}</td>
                  <td>{enDias(t.p90!)}</td>
                </>
              )}
            </tr>
          ))}
        </TablaCifras>
      )}
      {boton && <div className="bloque-enlaces">{boton}</div>}
    </Bloque>
  )
}

/** La mediana, en rojo si pasa de lo esperado. */
function Real({ dias, esperados }: { dias: number; esperados: number | null }) {
  const pasado = esperados !== null && dias > esperados
  return (
    <td className={pasado ? 'tarde' : undefined}>
      {enDias(dias)}
      {pasado && <span className="visualmente-oculto"> (más de lo esperado)</span>}
    </td>
  )
}

function Final({ resultados }: { resultados: Datos['resultados'] }) {
  const { como_terminan: final, dias_hasta_colocarse } = resultados
  const filas = [
    ['Terminan (colocadas)', final.terminan, final.porcentaje_terminan, 'verde'],
    ['Abandonan (bajas)', final.abandonan, final.porcentaje_abandonan, 'lila'],
  ] as const
  return (
    <Bloque titulo="Cómo terminan los recorridos">
      {final.clientas === 0 ? (
        <p className="nota">Todavía no ha terminado ninguna.</p>
      ) : (
        <ul className="barras">
          {filas.map(([texto, cuantas, porcentaje, color]) => (
            <BarraFila
              key={texto}
              nombre={texto}
              nota={`${cuantas} de ${contarClientas(final.clientas)}`}
              parte={porcentaje === null ? null : porcentaje / 100}
              color={color}
            >
              {porcentaje === null ? POCOS : enPorcentaje(porcentaje)}
            </BarraFila>
          ))}
        </ul>
      )}
      <Cifra
        texto="Tiempo hasta colocarse"
        mediana={dias_hasta_colocarse}
        cuantos={contarClientas(dias_hasta_colocarse.muestras)}
      />
    </Bloque>
  )
}

function Colocadas({ colocadas }: { colocadas: Datos['resultados']['colocadas'] }) {
  return (
    <Bloque titulo="Colocadas a los 3, 6 y 12 meses">
      <ul className="barras">
        {colocadas.map(({ meses, clientas, colocadas: cuantas, porcentaje }) => (
          <BarraFila
            key={meses}
            nombre={`Antes de ${meses} meses`}
            nota={`${cuantas} de ${contarClientas(clientas)}`}
            parte={porcentaje === null ? null : porcentaje / 100}
            color="verde"
          >
            {porcentaje === null ? POCOS : enPorcentaje(porcentaje)}
          </BarraFila>
        ))}
      </ul>
      <p className="nota bloque-pie">
        En cada plazo solo cuentan las que empezaron hace al menos ese tiempo.
      </p>
    </Bloque>
  )
}

function Abandonos({ abandonos }: { abandonos: Datos['resultados']['abandonos'] }) {
  const { dias_hasta_la_baja: baja, pasos } = abandonos
  return (
    <Bloque titulo="Cuándo y en qué paso abandonan">
      {baja.muestras === 0 ? (
        <p className="nota">No ha abandonado ninguna.</p>
      ) : (
        <>
          <Cifra
            texto="Tiempo desde el alta hasta la baja"
            mediana={baja}
            cuantos={contarClientas(baja.muestras)}
          />
          {pasos.length > 0 && (
            <TablaCifras
              nombre="Pasos en los que abandonan"
              columnas={['Paso que tenían en curso', 'Clientas']}
            >
              {pasos.map((p) => (
                <tr key={p.paso_id}>
                  <NombrePaso {...p} />
                  <td>{p.clientas}</td>
                </tr>
              ))}
            </TablaCifras>
          )}
        </>
      )}
    </Bloque>
  )
}

export default Metricas
