# Documentación

## Mockup

Cómo tiene que verse cada pantalla, con su captura y su issue: [`mockup/`](mockup/README.md).

## Modelo de datos

La base de datos (PostgreSQL 18) está en [`data/`](../data/README.md). Su documentación se genera desde la propia base de datos con [`data/db/generar_docs.py`](../data/db/generar_docs.py):

- [Diagrama entidad-relación](modelo-de-datos/diagrama.md): un diagrama por bloque y el modelo completo.
- [Diccionario de datos](modelo-de-datos/diccionario.md): cada tabla y campo, con su tipo, sus claves, sus reglas y para qué sirve.
- [Orden de inserción](modelo-de-datos/orden-de-insercion.md): qué tabla depende de cuál y el flujo de la aplicación.

## Métricas

Qué métricas ve el admin, cómo se calcula cada una y lo que falta para medirlas: [`metricas.md`](metricas.md).
