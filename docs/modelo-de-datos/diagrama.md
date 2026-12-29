# Diagrama entidad-relación

<!-- Generado con data/db/generar_docs.py. No lo edites a mano. -->

Cada línea es una clave foránea; su etiqueta es la columna que la guarda.
`||` uno obligatorio, `|o` uno opcional, `o{` cero o muchos, `o|` cero o uno.
El detalle de cada campo está en el [diccionario de datos](diccionario.md).

Primero va un diagrama por bloque, con sus tablas y las de otros bloques
a las que se relacionan (estas, sin campos). Al final, el modelo completo.

## Catálogos

```mermaid
erDiagram
    hito |o--o{ paso : "hito_id"
    hito ||--o{ duracion_normal : "hito_desde_id"
    hito ||--o{ duracion_normal : "hito_hasta_id"
    hito ||--o{ historico_paso : "hito_id"
    pais |o--o{ fase : "pais_id"
    pais |o--o{ hito : "pais_id"
    pais ||--o{ cliente : "pais_destino_id"
    pais ||--o{ cliente : "pais_origen_id"
    pais ||--o{ perfil : "pais_destino_id"
    pais ||--o{ perfil : "pais_origen_id"
    programa ||--o{ cliente : "programa_id"
    programa ||--o{ duracion_normal : "programa_id"
    programa ||--o{ perfil : "programa_id"
    pais {
        smallint id PK
        character codigo_iso UK
        text nombre
    }
    programa {
        smallint id PK
        text nombre UK
    }
    hito {
        smallint id PK
        text nombre
        smallint pais_id FK
        smallint orden
    }
```

## Usuarios y clientas

```mermaid
erDiagram
    cliente ||--o{ asignacion : "cliente_id"
    cliente ||--o{ cambio_estado : "cliente_id"
    cliente ||--o{ documento : "cliente_id"
    cliente ||--o| cliente_contacto : "cliente_id"
    pais ||--o{ cliente : "pais_destino_id"
    pais ||--o{ cliente : "pais_origen_id"
    programa ||--o{ cliente : "programa_id"
    usuario |o--o{ cliente : "responsable_id"
    usuario |o--o{ documento : "revisado_por"
    usuario |o--o| cliente : "usuario_id"
    usuario {
        integer id PK
        text auth_uid UK
        text rol
        text nombre
        boolean activo
        timestamp_with_time_zone ultimo_acceso
        timestamp_with_time_zone creado_en
    }
    cliente {
        integer id PK
        integer usuario_id FK,UK
        integer responsable_id FK
        text estado
        smallint programa_id FK
        smallint pais_origen_id FK
        smallint pais_destino_id FK
        text nivel_ingles
        text titulacion
        text objetivo
        text crm_id UK
        date fecha_alta
        date fecha_prevista_salida
    }
    cambio_estado {
        integer id PK
        integer cliente_id FK
        text estado
        date fecha
        timestamp_with_time_zone registrado_en
    }
    cliente_contacto {
        integer cliente_id FK,PK
        text nombre
        text apellidos
        text email
        text telefono
    }
```

## Recorridos

```mermaid
erDiagram
    contenido |o--o{ paso : "contenido_id"
    fase ||--o{ asignacion_fase : "fase_id"
    fase ||--o{ paso : "fase_id"
    fase ||--o{ perfil_fase : "fase_id"
    hito |o--o{ paso : "hito_id"
    pais |o--o{ fase : "pais_id"
    pais ||--o{ perfil : "pais_destino_id"
    pais ||--o{ perfil : "pais_origen_id"
    paso |o--o{ faq : "paso_id"
    paso |o--o{ paso : "version_de"
    paso ||--o{ tarea_cliente : "paso_id"
    perfil ||--o{ asignacion : "perfil_id"
    perfil ||--o{ perfil_fase : "perfil_id"
    programa ||--o{ perfil : "programa_id"
    contenido {
        integer id PK
        text tipo
        text titulo
        text ruta_bucket
        text url_externa
        text tipo_mime
        bigint tamano_bytes
        integer duracion_seg
        timestamp_with_time_zone fecha_subida
    }
    fase {
        integer id PK
        text nombre
        text descripcion
        smallint pais_id FK
    }
    paso {
        integer id PK
        integer fase_id FK
        smallint orden
        text nombre
        text tipo
        integer contenido_id FK
        smallint hito_id FK
        text depende_de
        boolean bloqueante
        smallint dias_esperados
        integer version_de FK
        timestamp_with_time_zone retirado_en
    }
    faq {
        integer id PK
        integer paso_id FK
        text pregunta
        text respuesta
        smallint orden
        boolean activa
    }
    perfil {
        integer id PK
        text nombre
        text descripcion
        smallint programa_id FK
        smallint pais_origen_id FK
        smallint pais_destino_id FK
        boolean activo
    }
    perfil_fase {
        integer perfil_id FK,PK
        integer fase_id FK,PK
        smallint orden
    }
```

## Seguimiento

```mermaid
erDiagram
    asignacion ||--o{ asignacion_fase : "asignacion_id"
    asignacion ||--o{ tarea_cliente : "asignacion_id"
    cliente ||--o{ asignacion : "cliente_id"
    cliente ||--o{ documento : "cliente_id"
    fase ||--o{ asignacion_fase : "fase_id"
    paso ||--o{ tarea_cliente : "paso_id"
    perfil ||--o{ asignacion : "perfil_id"
    tarea_cliente |o--o{ documento : "tarea_cliente_id"
    usuario |o--o{ documento : "revisado_por"
    asignacion {
        integer id PK
        integer cliente_id FK
        integer perfil_id FK
        date fecha_inicio
        date fecha_fin
    }
    asignacion_fase {
        integer asignacion_id FK,PK
        integer fase_id FK,PK
        smallint orden
    }
    tarea_cliente {
        integer id PK
        integer asignacion_id FK
        integer paso_id FK
        text estado
        date fecha_inicio
        date fecha_fin
        timestamp_with_time_zone fecha_registro
    }
    documento {
        integer id PK
        integer cliente_id FK
        integer tarea_cliente_id FK
        text ruta_bucket
        text nombre_original
        text tipo_mime
        bigint tamano_bytes
        timestamp_with_time_zone subido_en
        text estado
        text comentario_revision
        integer revisado_por FK
        timestamp_with_time_zone revisado_en
    }
```

## Plazos

```mermaid
erDiagram
    hito ||--o{ duracion_normal : "hito_desde_id"
    hito ||--o{ duracion_normal : "hito_hasta_id"
    hito ||--o{ historico_paso : "hito_id"
    programa ||--o{ duracion_normal : "programa_id"
    historico_paso {
        integer id PK
        text profe
        text programa
        smallint hito_id FK
        date fecha
        text fiabilidad
        text tiempo_desde_que_empezo
    }
    duracion_normal {
        smallint programa_id FK,PK
        smallint hito_desde_id FK,PK
        smallint hito_hasta_id FK,PK
        numeric dias_p25
        numeric dias_mediana
        numeric dias_p75
        numeric dias_p90
        integer muestras
        timestamp_with_time_zone calculado_en
    }
```

## Modelo completo

```mermaid
erDiagram
    asignacion ||--o{ asignacion_fase : "asignacion_id"
    asignacion ||--o{ tarea_cliente : "asignacion_id"
    cliente ||--o{ asignacion : "cliente_id"
    cliente ||--o{ cambio_estado : "cliente_id"
    cliente ||--o{ documento : "cliente_id"
    cliente ||--o| cliente_contacto : "cliente_id"
    contenido |o--o{ paso : "contenido_id"
    fase ||--o{ asignacion_fase : "fase_id"
    fase ||--o{ paso : "fase_id"
    fase ||--o{ perfil_fase : "fase_id"
    hito |o--o{ paso : "hito_id"
    hito ||--o{ duracion_normal : "hito_desde_id"
    hito ||--o{ duracion_normal : "hito_hasta_id"
    hito ||--o{ historico_paso : "hito_id"
    pais |o--o{ fase : "pais_id"
    pais |o--o{ hito : "pais_id"
    pais ||--o{ cliente : "pais_destino_id"
    pais ||--o{ cliente : "pais_origen_id"
    pais ||--o{ perfil : "pais_destino_id"
    pais ||--o{ perfil : "pais_origen_id"
    paso |o--o{ faq : "paso_id"
    paso |o--o{ paso : "version_de"
    paso ||--o{ tarea_cliente : "paso_id"
    perfil ||--o{ asignacion : "perfil_id"
    perfil ||--o{ perfil_fase : "perfil_id"
    programa ||--o{ cliente : "programa_id"
    programa ||--o{ duracion_normal : "programa_id"
    programa ||--o{ perfil : "programa_id"
    tarea_cliente |o--o{ documento : "tarea_cliente_id"
    usuario |o--o{ cliente : "responsable_id"
    usuario |o--o{ documento : "revisado_por"
    usuario |o--o| cliente : "usuario_id"
    pais {
        smallint id PK
        character codigo_iso UK
        text nombre
    }
    programa {
        smallint id PK
        text nombre UK
    }
    hito {
        smallint id PK
        text nombre
        smallint pais_id FK
        smallint orden
    }
    usuario {
        integer id PK
        text auth_uid UK
        text rol
        text nombre
        boolean activo
        timestamp_with_time_zone ultimo_acceso
        timestamp_with_time_zone creado_en
    }
    cliente {
        integer id PK
        integer usuario_id FK,UK
        integer responsable_id FK
        text estado
        smallint programa_id FK
        smallint pais_origen_id FK
        smallint pais_destino_id FK
        text nivel_ingles
        text titulacion
        text objetivo
        text crm_id UK
        date fecha_alta
        date fecha_prevista_salida
    }
    cambio_estado {
        integer id PK
        integer cliente_id FK
        text estado
        date fecha
        timestamp_with_time_zone registrado_en
    }
    cliente_contacto {
        integer cliente_id FK,PK
        text nombre
        text apellidos
        text email
        text telefono
    }
    contenido {
        integer id PK
        text tipo
        text titulo
        text ruta_bucket
        text url_externa
        text tipo_mime
        bigint tamano_bytes
        integer duracion_seg
        timestamp_with_time_zone fecha_subida
    }
    fase {
        integer id PK
        text nombre
        text descripcion
        smallint pais_id FK
    }
    paso {
        integer id PK
        integer fase_id FK
        smallint orden
        text nombre
        text tipo
        integer contenido_id FK
        smallint hito_id FK
        text depende_de
        boolean bloqueante
        smallint dias_esperados
        integer version_de FK
        timestamp_with_time_zone retirado_en
    }
    faq {
        integer id PK
        integer paso_id FK
        text pregunta
        text respuesta
        smallint orden
        boolean activa
    }
    perfil {
        integer id PK
        text nombre
        text descripcion
        smallint programa_id FK
        smallint pais_origen_id FK
        smallint pais_destino_id FK
        boolean activo
    }
    perfil_fase {
        integer perfil_id FK,PK
        integer fase_id FK,PK
        smallint orden
    }
    asignacion {
        integer id PK
        integer cliente_id FK
        integer perfil_id FK
        date fecha_inicio
        date fecha_fin
    }
    asignacion_fase {
        integer asignacion_id FK,PK
        integer fase_id FK,PK
        smallint orden
    }
    tarea_cliente {
        integer id PK
        integer asignacion_id FK
        integer paso_id FK
        text estado
        date fecha_inicio
        date fecha_fin
        timestamp_with_time_zone fecha_registro
    }
    documento {
        integer id PK
        integer cliente_id FK
        integer tarea_cliente_id FK
        text ruta_bucket
        text nombre_original
        text tipo_mime
        bigint tamano_bytes
        timestamp_with_time_zone subido_en
        text estado
        text comentario_revision
        integer revisado_por FK
        timestamp_with_time_zone revisado_en
    }
    historico_paso {
        integer id PK
        text profe
        text programa
        smallint hito_id FK
        date fecha
        text fiabilidad
        text tiempo_desde_que_empezo
    }
    duracion_normal {
        smallint programa_id FK,PK
        smallint hito_desde_id FK,PK
        smallint hito_hasta_id FK,PK
        numeric dias_p25
        numeric dias_mediana
        numeric dias_p75
        numeric dias_p90
        integer muestras
        timestamp_with_time_zone calculado_en
    }
```
