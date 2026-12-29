# Métricas del panel

Qué métricas ve el admin y cómo se calcula cada una. Lo acordó el equipo en la [discusión #58](https://github.com/carlospm2004/Data-project1-profes-nomadas/discussions/58) para la [#32](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/32). Las programan la [#40](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/40) (API) y la [#47](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/47) (pantalla).

## Lo decidido

Se elige la **opción C por fases**: los datos que ya hay, las fechas de cada cambio de estado y un registro básico de la actividad de las clientas. La D (clics, tiempo por página y mapas de calor) se descarta: aporta poco para lo que cuesta en privacidad.

| Fase | Qué entra | Datos |
|---|---|---|
| 1. Entrega 2 (31 de diciembre) | Las métricas de los bloques 1, 2 y 3 | Los que ya hay. La tabla `cambio_estado` ya está en develop (PR #76) y los datos de prueba se ampliaron en la #83 |
| 2. Entrega 3 | De la actividad, «¿Te ha servido?», búsquedas sin resultado y contenido abierto | Datos simulados y la profe fija de la #34 |
| 3. Con el login (Entrega 4) | La última actividad de cada clienta | Hace falta saber quién es cada una |
| 4. Al final, si da tiempo | Hasta dónde se ve cada vídeo | Antes hay que preguntar a la empresa (ver más abajo) |

Se añaden tres métricas que propuso Andrés: tiempo total hasta colocarse, clientas por fase y clientas sin perfil. Se quitan, por ahora, los **documentos rechazados por paso**: habrá pocos y se borran con cada baja.

## Reglas para todas

- **Terminar:** la clienta pasa a `colocada`. Cuenta como colocada desde que **empieza a trabajar**, no desde que acepta la oferta: el equipo la marca ese día. Falta que lo confirme la empresa.
- **Abandonar:** la clienta pasa a `baja` sin haber estado nunca `colocada`. Una colocada que luego pide la baja cuenta como que terminó, no como abandono. Se sabe con `cambio_estado`.
- **Fases quitadas de un perfil:** sus tareas no cuentan en ninguna métrica. Hay que cruzar las tareas con `perfil_fase`, como hace `leer_tareas()` en `progreso.py`. Si no, el avance no coincidiría con el de la ficha y un paso de esa fase que se quedó en curso saldría como retraso.
- **Pasos omitidos:** no cuentan en el avance, ni arriba ni abajo, ni en los tiempos. Desde la PR #68 también guardan `fecha_fin`, así que hay que filtrarlos por `estado`.
- **Tiempos:** con la mediana, porque un caso muy lento no la mueve. Los días en pausa no cuentan: se descuentan con `cambio_estado`, como ya hace `backend/app/pausas.py`.
- **Pocos datos:** cada número dice cuántas clientas incluye. Con menos de **5**, solo se enseña el recuento, sin medianas ni porcentajes (el mismo mínimo que el ritmo, `MINIMO_PROFES` en `progreso.py`).
- **Filtros:** programa (`cliente.programa_id`), destino (`cliente.pais_destino_id`) y responsable (`cliente.responsable_id`). Se aplican a todas las métricas salvo donde se indica.
- **Versiones de un paso** (#39): las copias se agrupan con su paso original, con `coalesce(paso.version_de, paso.id)`.
- **Recorrido abierto:** la asignación con `asignacion.fecha_fin` vacía. Al colocar a una clienta o darla de baja, su recorrido se cierra.

## Bloque 1. A quién atender hoy

Para la pantalla de Resumen y la parte de arriba de Métricas.

| Métrica | Para qué | Cómo se calcula | Tablas |
|---|---|---|---|
| Clientas que necesitan un empujón | Saber a quién ayudar hoy | Clientas activas con el ritmo en `empujon`: los días desde su último hito superan el p90 de lo que tardaron otras profes. Es el mismo cálculo que `calcular_ritmo()` en `progreso.py` (decidido en la #38). Solo se calcula para Irlanda, que es de donde hay histórico | `cliente`, `tarea_cliente`, `paso`, `hito`, `duracion_normal`, `cambio_estado` |
| Pasos con retraso hoy | Saber qué tarea se ha pasado de plazo | Tareas `en_curso` de recorridos abiertos de clientas activas cuyos días en el paso (desde `tarea_cliente.fecha_inicio`, sin pausas) superan `paso.dias_esperados`. No cuentan si su último documento está pendiente de revisar: la clienta ya entregó | `tarea_cliente`, `paso`, `asignacion`, `documento`, `cambio_estado` |
| Documentos por revisar | Repartir el trabajo del equipo | Número de documentos con `documento.estado = 'pendiente'` que se pueden revisar: los mismos que la cola de revisión (`GET /api/documentos?estado=pendiente`), es decir, de un paso `subir` pendiente o en curso de un recorrido abierto. Uno sin paso o de una clienta ya colocada no cuenta | `documento`, `tarea_cliente`, `asignacion`, `paso` |
| Días que tardamos en revisar | Ver si el equipo responde a tiempo | Mediana de días entre `documento.subido_en` y `documento.revisado_en` de los documentos revisados (aceptados o rechazados). Los documentos de una baja se borran, así que no cuentan | `documento` |
| De quién es la espera | Saber quién tiene que moverse | Tareas `en_curso` de recorridos abiertos de clientas activas, agrupadas por `paso.depende_de`: profe, equipo o externo. Si su último documento está pendiente de revisar, cuenta como **equipo** aunque el paso dependa de la profe | `tarea_cliente`, `paso`, `documento` |

## Bloque 2. Cómo va el proceso

| Métrica | Para qué | Cómo se calcula | Tablas |
|---|---|---|---|
| Clientas por estado | Ver la situación general | Número de clientas por `cliente.estado`: activa, pausada, colocada y baja. Las bajas se conservan sin datos personales, así que se pueden contar | `cliente` |
| Clientas por ritmo | Ver cuántas van bien | De las clientas activas, cuántas van `bien`, `lento` o necesitan un `empujon`. Las que salen `sin-datos` no entran en el reparto: se dice cuántas clientas tienen datos para comparar | Las del empujón |
| Clientas por fase | Ver dónde está la gente | Clientas activas o en pausa con recorrido abierto, agrupadas por la fase de su primera tarea `en_curso` (la misma que «Fase 2 de 6» en `buscar_fase_actual()`) | `asignacion`, `tarea_cliente`, `paso`, `fase`, `perfil_fase` |
| Clientas sin perfil | Que nadie se quede sin recorrido | Clientas activas o en pausa sin ninguna asignación abierta | `cliente`, `asignacion` |
| Avance medio por perfil | Comparar recorridos | Para cada recorrido abierto: tareas `hecha` entre tareas que no están `omitida`. Después, la media por perfil, con cuántas clientas incluye | `asignacion`, `tarea_cliente`, `perfil` |
| Avance medio por fase | Ver qué fase cuesta más | Lo mismo, pero solo con las tareas de cada fase | `tarea_cliente`, `paso`, `fase` |
| Dónde se atascan | Decidir qué paso mejorar | Por paso: cuántas clientas lo tienen ahora `en_curso` y cuántas de ellas con retraso. Se ordena por las que tienen retraso | Las de «Pasos con retraso hoy» |
| Tiempo por paso | Ver si los días esperados son realistas | Por paso: mediana, p75 y p90 de los días entre `fecha_inicio` y `fecha_fin` de las tareas `hecha`, sin los días en pausa, frente a los `dias_esperados` del paso original, que es el actual (las copias de versiones anteriores se agrupan con él). El p75 y el p90 solo los ve el admin (discusión #65). No usa el histórico de Irlanda, sino las tareas de la app | `tarea_cliente`, `paso`, `cambio_estado` |

## Bloque 3. Resultados

Se calculan con `cambio_estado`, que guarda la fecha real de cada cambio. Al principio iban en la Entrega 3, porque con los datos de prueba de entonces casi todo salía vacío; con los de la #83 ya se pueden enseñar y entran en la #40.

| Métrica | Para qué | Cómo se calcula | Tablas |
|---|---|---|---|
| Colocadas a los 3, 6 y 12 meses | Ver si el servicio mejora | Para cada plazo N, entre las clientas con `cliente.fecha_alta` de hace al menos N meses: el porcentaje con un cambio a `colocada` antes de cumplir N meses desde el alta. Las que empezaron hace menos no entran, porque aún no han tenido tiempo | `cliente`, `cambio_estado` |
| Cómo terminan los recorridos | Ver cuántas lo consiguen | De las clientas que hoy están colocadas o de baja: cuántas terminan (están colocadas, o de baja después de haberlo estado) y cuántas abandonan (de baja sin haber estado nunca colocadas). Así cada clienta cuenta en uno de los dos. Una colocada que volvió a activa no ha terminado y no entra | `cliente`, `cambio_estado` |
| Cuándo y en qué paso abandonan | Actuar antes de ese punto | De las que abandonan: la mediana de días activa desde el alta hasta la baja y el paso que tenían en curso al darse de baja (las tareas se conservan al cerrar el recorrido) | `cambio_estado`, `asignacion`, `tarea_cliente`, `paso` |
| Tiempo total hasta colocarse | Saber cuánto se tarda de verdad | Mediana de días activa desde el inicio de su primera asignación (`asignacion.fecha_inicio`) hasta el primer cambio a `colocada`. Si se ha colocado más de una vez, cuenta la primera | `asignacion`, `cambio_estado` |

## Bloque 4. Actividad de las clientas (fases 2 a 4)

Necesita datos que hoy no se guardan (ver «Lo que falta en el modelo»).

| Métrica | Para qué | Cómo se calcula | Cuándo |
|---|---|---|---|
| Preguntas que no ayudan | Mejorar las preguntas frecuentes | Por pregunta: porcentaje de «No» en «¿Te ha servido?». Sin guardar quién responde | Fase 2 |
| Dudas sin respuesta | Saber qué falta en Dudas | Las búsquedas sin ningún resultado, agrupadas por texto. Sin guardar quién busca | Fase 2 |
| Contenido más y menos abierto | Ver qué material se usa | Número de aperturas de cada contenido | Fase 2 |
| Clientas sin actividad reciente | Llamar antes de que se desconecten | Clientas activas cuya última actividad es de hace más de X días. X está por decidir | Fase 3, con el login |
| Vídeos que se dejan a medias | Acortarlos o rehacerlos | Por vídeo: mediana del porcentaje visto (sobre `contenido.duracion_seg`) | Fase 4, si la plataforma de vídeo no lo da ya |

## A tener en cuenta en la #40 y la #47

- **Pasos con retraso y documentos por revisar:** «Pasos con retraso hoy» no cuenta los que tienen el documento pendiente de revisar, pero `dias_retraso` de la API de progreso sí los cuenta. Para que el número y la lista de clientas coincidan, esa API dice qué pasos están `por_revisar` y la lista los marca «Por revisar» en vez de «Con retraso» (#47).

## Lo que falta en el modelo

- **Bloques 1 a 3:** no falta nada. Salen de las tablas que ya hay.
- **Actividad (bloque 4):** hace falta una tabla nueva para registrar las acciones: abrir un contenido, hasta dónde se ve un vídeo, buscar en Dudas y responder «¿Te ha servido?». La valoración y las búsquedas se guardan sin la clienta. Su diseño se decide en la [#84](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/84), antes de la Entrega 3.
- **Datos de prueba:** con las 12 clientas de la Entrega 1, casi todas las métricas por perfil se quedaban por debajo del mínimo de 5. La [#83](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/83) las amplía a 33, con al menos 5 con recorrido abierto en cada perfil.

## Preguntas para la empresa

1. **«Colocada»:** ¿cuenta desde que empieza a trabajar o desde que acepta la oferta? Aquí se propone lo primero.
2. **Base legal:** para seguir la actividad de cada clienta (última actividad, vídeos vistos) hace falta una base legal e informarlas. Según la guía de la AEPD, solo se libran del consentimiento las estadísticas anónimas. Hay que preguntarlo antes del 14 de enero. Sin respuesta, esa parte se queda con datos simulados.
3. **Vídeos:** ¿en qué plataforma están? Si es YouTube o Vimeo, puede que ya den la retención de cada vídeo y no haga falta medirla aquí.
