# Orden de inserción

<!-- Generado con data/db/generar_docs.py. No lo edites a mano. -->

Una tabla solo se puede rellenar cuando ya existen las filas a las que
apuntan sus claves foráneas. Las tablas del mismo nivel no dependen entre
sí y se pueden rellenar en cualquier orden. Para borrar, el orden es el
inverso (salvo las claves con `ON DELETE CASCADE` o `SET NULL`, que la
base de datos resuelve sola; ver el [diccionario](diccionario.md)).

| Nivel | Tabla | Bloque | Depende de |
|---|---|---|---|
| 0 | [`pais`](diccionario.md#pais) | Catálogos | — |
| 0 | [`programa`](diccionario.md#programa) | Catálogos | — |
| 0 | [`usuario`](diccionario.md#usuario) | Usuarios y clientas | — |
| 0 | [`contenido`](diccionario.md#contenido) | Recorridos | — |
| 1 | [`hito`](diccionario.md#hito) | Catálogos | `pais` |
| 1 | [`cliente`](diccionario.md#cliente) | Usuarios y clientas | `pais`, `programa`, `usuario` |
| 1 | [`fase`](diccionario.md#fase) | Recorridos | `pais` |
| 1 | [`perfil`](diccionario.md#perfil) | Recorridos | `pais`, `programa` |
| 2 | [`cambio_estado`](diccionario.md#cambio_estado) | Usuarios y clientas | `cliente` |
| 2 | [`cliente_contacto`](diccionario.md#cliente_contacto) | Usuarios y clientas | `cliente` |
| 2 | [`paso`](diccionario.md#paso) | Recorridos | `contenido`, `fase`, `hito`, `paso` |
| 2 | [`perfil_fase`](diccionario.md#perfil_fase) | Recorridos | `fase`, `perfil` |
| 2 | [`asignacion`](diccionario.md#asignacion) | Seguimiento | `cliente`, `perfil` |
| 2 | [`historico_paso`](diccionario.md#historico_paso) | Plazos | `hito` |
| 2 | [`duracion_normal`](diccionario.md#duracion_normal) | Plazos | `hito`, `programa` |
| 3 | [`faq`](diccionario.md#faq) | Recorridos | `paso` |
| 3 | [`asignacion_fase`](diccionario.md#asignacion_fase) | Seguimiento | `asignacion`, `fase` |
| 3 | [`tarea_cliente`](diccionario.md#tarea_cliente) | Seguimiento | `asignacion`, `paso` |
| 4 | [`documento`](diccionario.md#documento) | Seguimiento | `cliente`, `tarea_cliente`, `usuario` |

## Flujo de la aplicación

El mismo orden, contado como lo hace la empresa:

1. **Catálogos:** países, programas e hitos.
2. **El equipo:** los usuarios admin.
3. **La plantilla de recorridos:** contenidos, fases, pasos (con su hito si lo
   tienen), FAQ y perfiles, y qué fases lleva cada perfil.
4. **El alta de una clienta:** su usuario (si ya tiene login), la clienta y su
   contacto.
5. **Asignarle su recorrido:** la asignación al perfil y una tarea por paso.
6. **Seguir su avance:** se actualizan las tareas y se suben y revisan documentos.
7. **Plazos:** el histórico se carga aparte y `recalcular_duracion_normal()`
   rellena `duracion_normal`.

Los scripts de `data/db/init/` siguen este orden: del `01` al `06` crean las
tablas y los índices, y del `07` al `09` insertan los datos de prueba.
