# Issue #37: entrega anticipada y límites de revisión

Estado: entrega anticipada, rectificación a rechazado y corrección de fechas
aprobadas e implementadas, conservando solo la última revisión por entrega.

Referencia de revisión:
https://github.com/carlospm2004/Data-project1-profes-nomadas/pull/72#issuecomment-8126891690

## Entrega anticipada

- Se admiten tareas `subir` pendientes o en curso y asignaciones abiertas.
- Se comprueban los bloqueantes mediante las mismas funciones que al completar
  una tarea en #60. La aceptación vuelve a comprobarlos, por si han cambiado.
- Subir solo crea el documento y el fichero; no cambia estados ni fechas.
- Sigue habiendo como máximo un documento pendiente por tarea. Un pendiente o
  aceptado no se sustituye. Tras un rechazo se crea otro intento sin borrar el
  anterior, siempre que ningún bloqueante impida esa nueva entrega.
- Aceptar usa `aplicar_cambio()` desde pendiente o en curso, dentro de la misma
  transacción que registra la revisión. Si falta el inicio se obtiene mediante
  `inicio_al_adelantarse()`; si ya estaba en curso se conserva el inicio.
- Rechazar conserva exactamente el estado y las fechas actuales de la tarea.
  Puede continuar pendiente o haber entrado automáticamente en curso desde que
  se entregó. Un bloqueante aparecido después no impide rechazar.
- La cola incluye entregas de tareas pendientes y en curso, sin asignaciones
  cerradas. Las reglas de métricas y avisos durante la revisión se conservan.

## Fechas y protecciones

Una entrega del día 3 puede preceder al inicio formal el día 5 y aceptarse el
día 6. El inicio no indica cuándo se subió el fichero. Se mantienen inicio <=
fin y entrega <= aceptación. No hay un orden obligatorio entre inicio y entrega.
Las correcciones indirectas de inicio conservan el estado, el fin, el registro y
las revisiones de la tarea aceptada, y no pueden superar su fin ni su aceptación.
La comparación con la aceptación se realiza por día en PostgreSQL.

Las tareas con una entrega pendiente se comparan antes y después de cualquier
cambio de estado/fecha o propagación de #68. Antes de recolocar no se admite
ninguna alteración. Después de la recolocación solo se permite la promoción de
pendiente, sin fechas, a en curso con su inicio calculado por las funciones de
#60/#68. Fin y registro permanecen nulos. Una democión, omisión, deshacer o cambio
de fechas incompatible sigue revirtiendo toda la transacción con 409.

No se modifica el algoritmo general de recolocación, no se crea una segunda tarea
en curso en la fase y no se pierde progreso posterior ya completado. Entregas,
revisiones y avance reservan primero la asignación; la revisión reserva después
el documento. Se revalidan los estados tras los bloqueos.

## Rectificar una aceptación

Se permite pasar de aceptado a rechazado con motivo obligatorio mediante el
PATCH de revisión. Se sobrescriben estado, comentario, revisor y fecha de revisión.
Se acepta explícitamente perder los datos de la aceptación original. El fichero,
fecha de entrega y demás metadatos permanecen intactos; se conservan todos los
intentos, cada uno con su última decisión. No se modifica el modelo.

La tarea debe estar hecha y la asignación abierta. Documento y retroceso se
confirman juntos, reservando asignación y después documento. Se reutiliza
`aplicar_cambio(pendiente)`: fin y registro se borran, el inicio se conserva o
recalcula, y el estado vuelve a curso o pendiente según el recorrido actual.
No se reconstruye exactamente la situación anterior a la aceptación.

Las posteriores hechas/omitidas mantienen estado, fechas y documentos. Las que
estaban en curso pueden volver a pendiente por la recolocación; las fases
paralelas no dependientes se conservan. Si era bloqueante se devuelven las
hechas posteriores en `tarea.posteriores_afectadas`. Si otra entrega pendiente
impide el retroceso, devuelve 409 y revierte también la rectificación. Una
posterior que ya esté pendiente y no cambie no lo impide.

La respuesta de revisión añade `tarea` con el resultado del avance o retroceso;
al rechazar un pendiente sin modificar la tarea es `null`. Un rechazado no se
revisa otra vez y un aceptado no vuelve directamente a pendiente. Una nueva
entrega tras la rectificación sigue las condiciones habituales de rechazo.

## Corrección independiente de fechas

Se permite `PATCH /api/tareas/{id}` con `hecha` y fecha solo si la tarea documental
ya está hecha, tiene un aceptado y su asignación está abierta. No se permite
completar manualmente una pendiente o en curso, ni deshacer una aceptada por ese
endpoint. Tras una rectificación concurrente, la corrección devuelve 409.

`fecha_fin` es la fecha efectiva; `fecha_registro` y los timestamps de revisión
conservan cuándo se registraron las acciones. No se modifica ningún campo del
documento al corregir. La fecha no puede ser futura ni anterior al inicio o a la
entrega del aceptado. Se reutiliza #68 para propagar inicios y validar el fin de
posteriores, conservando adelantados y protecciones de pendientes. Todo es atómico.

## Limitaciones

- No se añade auditoría de todas las revisiones ni de las correcciones de fecha.
- Los datos de una aceptación rectificada se pierden; se conserva el rechazo.
- El deshacer manual de una tarea con documento aceptado sigue prohibido.
- El cliente no sustituye un aceptado. Si necesita actualizarlo contacta con el
  equipo por WhatsApp; el eventual mecanismo de actualización queda fuera de #37.
- La autorización real sigue pendiente de autenticación. La identidad provisional
  no es seguridad. Rectificación y corrección de fechas serán exclusivas del admin.
- Una pérdida de conexión al confirmar requiere comprobar el estado antes de
  repetir la operación; la aplicación no puede deducir si PostgreSQL confirmó.
