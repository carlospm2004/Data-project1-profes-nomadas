# DESIGN.md — Guía visual del frontend

Esta guía recoge cómo tiene que verse la webapp de Profes Nómadas. Sirve para que todas las pantallas sigan la misma estética, la haga quien la haga (una persona del equipo o un agente de IA).

Se basa en dos fuentes de la empresa:

- La **presentación del reto**: colores y tipografías de la marca.
- El **prototipo de interfaz** que nos pasaron: portal de la clienta en el móvil y panel del equipo en el escritorio.

> **Importante:** la referencia visual es el prototipo de la empresa, **no** las pantallas que hay ahora en el código (Inicio y Países). Esas pantallas son del esqueleto: solo sirven para comprobar que el frontend, la API y la base de datos se comunican. No tienen diseño y no se deben copiar.

El resultado de aplicar esta guía a cada pantalla está en el [mockup](docs/mockup/README.md): 21 capturas con la issue de cada una.

Si una pantalla necesita algo que no está aquí, se usa lo más parecido de esta guía y se propone añadirlo en una PR. No se inventan colores, fuentes ni componentes nuevos por cuenta propia.

---

## 1. Principios

1. **Cercana y cálida.** Fondo crema, esquinas redondeadas y textos en tono amable. La clienta está en pleno cambio de vida y la app tiene que transmitir calma, no parecer un programa de gestión.
2. **Una cosa clara cada vez.** Cada pantalla de la clienta responde a «¿voy bien?» y «¿qué hago ahora?». Un solo próximo paso, con un solo botón principal.
3. **Comparar siempre con lo normal.** Los plazos se enseñan al lado de la franja normal (`duracion_normal`) y con su semáforo. Un número suelto («42 d») no dice nada.
4. **Móvil para la clienta, escritorio para el equipo.** El portal de la clienta se diseña primero para el móvil. El panel de administración, para la pantalla del ordenador.
5. **Lo importante se ve sin buscarlo.** Alertas, clientas fuera de plazo y dudas sin responder van arriba y con color. El resto, en tono neutro.

---

## 2. Colores

Son los colores de la presentación de la marca. En el código se usan siempre mediante las variables CSS de la sección 9, nunca escribiendo el código hexadecimal a mano.

### Colores de la marca

| Variable | Color | Para qué se usa |
| --- | --- | --- |
| `--pn-rojo` | `#E94A4A` | Logotipo, títulos grandes, números destacados, iconos y adornos |
| `--pn-crema` | `#F4F3EB` | Fondo de la aplicación |
| `--pn-blanco` | `#FFFFFF` | Fondo de tarjetas, tablas y menú lateral |
| `--pn-lila` | `#DFBCDB` | Opción activa del menú y etiquetas de programa |
| `--pn-amarillo` | `#F7E8C7` | Avisos informativos y etiquetas de estado |
| `--pn-verde` | `#768F75` | Tareas hechas (casillas y tramos completados) |
| `--pn-naranja` | `#FF751F` | Alerta de plazo: por encima de lo normal |
| `--pn-azul` | `#C9D7E5` | Etiquetas informativas neutras |
| `--pn-gris` | `#706B5C` | Texto secundario: subtítulos, fechas, notas |

### Colores de apoyo (para que se pueda leer bien)

Algunos colores de la marca son claros y, como **texto pequeño**, no se leen bien sobre blanco o crema. Para esos casos se usa su versión oscura, que se parece a simple vista y cumple el contraste mínimo de accesibilidad (WCAG AA, 4,5:1).

| Variable | Color | Para qué se usa | Contraste sobre blanco |
| --- | --- | --- | --- |
| `--pn-texto` | `#2E2B26` | Texto principal | 14,1:1 |
| `--pn-rojo-oscuro` | `#C5383A` | Botón principal, enlaces y texto rojo pequeño | 5,3:1 |
| `--pn-verde-oscuro` | `#4F6B4E` | Texto en verde («Va bien», «ok») | 5,9:1 |
| `--pn-naranja-oscuro` | `#A84800` | Texto en naranja | 5,8:1 |
| `--pn-borde` | `#E6E1D6` | Bordes de tarjetas, tablas y separadores | (decorativo) |

**Regla rápida:** el rojo de la marca (`#E94A4A`) se usa para cosas **grandes** (títulos, el logotipo, números de las tarjetas de resumen) o como **relleno de adorno**. Para botones con texto blanco y para texto normal se usa `--pn-rojo-oscuro`.

---

## 3. Tipografía

La presentación de la marca usa dos fuentes:

| Uso | Fuente de la marca | Mientras no tengamos la licencia |
| --- | --- | --- |
| Títulos | **Hagrid** (Extrabold), redonda y con mucho peso | `system-ui` en negrita (800) |
| Texto | **Object Sans** | `system-ui` (fuente del sistema) |

> Las dos fuentes son de pago. **No se suben los archivos de fuente al repositorio** (es público) hasta que la empresa confirme que tiene licencia para usarlas en la web. Mientras tanto, se usa la fuente del sistema, que ya está configurada.

### Tamaños

| Elemento | Tamaño | Peso | Ejemplo en el prototipo |
| --- | --- | --- | --- |
| Título de página | 28 px | 800 | «Buenos días, Sonia» |
| Título de tarjeta | 20 px | 800 | «Línea de tiempo vs. lo normal» |
| Número destacado | 34 px | 800 | «87» clientas activas |
| Texto normal | 16 px | 400 | Textos de las tarjetas |
| Texto de tabla | 16 px | 400 | Filas de una tabla |
| Texto pequeño | 13 px | 400 | Fechas, notas, etiquetas |

- Interlineado de 1,5 en el texto y de 1,2 en los títulos.
- Los títulos se escriben en minúsculas con mayúscula solo al principio («Mi proceso», no «MI PROCESO» ni «Mi Proceso»).

---

## 4. Espacios, bordes y sombras

- **Espacios**: siempre múltiplos de 4 px. Los más usados: 8, 12, 16, 24 y 32 px.
  - Dentro de una tarjeta: 16 px (24 px en escritorio).
  - Entre tarjetas: 12 px en el móvil y 20 px en el escritorio.
  - Márgenes de la página: 16 px en el móvil y 36 px en el escritorio.
- **Esquinas redondeadas**:
  - Tarjetas: 16 px.
  - Botones del menú y campos de formulario: 8 px.
  - Botones, etiquetas y chips: totalmente redondos (`999px`).
- **Bordes**: 1 px de color `--pn-borde`.
- **Sombras**: no se usan. Las tarjetas se separan del fondo por el blanco sobre crema y el borde.

---

## 5. Estructura de las pantallas

### Panel del equipo (escritorio)

```
┌──────────────────────────────────────────────────────────────┐
│ Profes ★ Nómadas │ Panel del equipo  Ver como profe (L) Laura│
├──────────┬───────────────────────────────────────────────────┤
│   (▦)    │  Título de la página                              │
│ Resumen  │  Subtítulo en gris                                │
│          │                                                   │
│    ☺     │  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐      │
│ Clientas │  │ Número │ │ Número │ │ Número │ │ Número │      │
│ ──────── │  └────────┘ └────────┘ └────────┘ └────────┘      │
│    ⇄     │  ┌───────────────────────────────────────────┐    │
│  Fases   │  │ Tarjeta con tabla                         │    │
│    …     │  └───────────────────────────────────────────┘    │
└──────────┴───────────────────────────────────────────────────┘
```

- Barra fija arriba, de 68 px y fondo blanco: logotipo, nombre de la zona, botón para cambiar de vista y persona que ha entrado.
- Menú lateral fijo, de 116 px y fondo blanco. Cada opción es un icono de línea con su nombre debajo.
- La opción activa lleva una píldora `--pn-lila` detrás del icono.
- Contenido con un ancho máximo de 1252 px.

### Portal de la clienta (móvil)

```
┌──────────────────────────┐
│ Profes ★ Nómadas    Ver… │  ← barra blanca con el logotipo
├──────────────────────────┤
│ ┌──────────────────────┐ │
│ │ Hola, Lucía          │ │  ← tarjeta de viaje, en todas las pantallas:
│ │ Fase 2 de 6 ▬ ▬ ▭ ▭  │ │    el saludo, la fase y el progreso
│ └──────────────────────┘ │
│ ┌──────────────────────┐ │
│ │ ¿Voy bien?           │ │  ← tarjetas una debajo de otra
│ └──────────────────────┘ │
├──────────────────────────┤
│ Inicio  Proceso  Aula  … │  ← barra de navegación inferior
└──────────────────────────┘
```

- Una sola columna, ancho máximo de 480 px.
- Barra fija arriba, de 56 px y fondo blanco: logotipo y botón para cambiar de vista.
- Todas las pantallas empiezan con la tarjeta de viaje: cabecera azul con el programa, el saludo, el trayecto y el sello del país; debajo, la fase actual y la barra de progreso por fases.
- Barra de navegación fija abajo, con un máximo de 5 opciones: icono de línea y nombre. La activa, con una píldora `--pn-lila` detrás del icono.

Los iconos son de línea, como en el [mockup](docs/mockup/README.md).

### Tamaños de pantalla

| Nombre | Ancho | Qué cambia |
| --- | --- | --- |
| Móvil | hasta 767 px | Una columna. El menú lateral del equipo se esconde tras un botón |
| Tableta | 768–1023 px | Tarjetas en dos columnas |
| Escritorio | desde 1024 px | Menú lateral visible y tarjetas en rejilla |

---

## 6. Componentes

| Componente | Cómo es |
| --- | --- |
| **Tarjeta** | Fondo blanco, borde de 1 px, esquinas de 16 px. Título arriba (20 px, 800) y contenido debajo |
| **Números principales** | Una fila sobre el fondo, sin tarjetas: número grande (34 px) y su texto al lado, separados por líneas. En rojo si es una alerta |
| **Tarjeta de viaje** | Tarjeta con cabecera azul: programa, título, trayecto y sello del país. Debajo puede llevar un corte de billete (línea de puntos con muescas) |
| **Tabla** | Dentro de una tarjeta. Cabecera en gris sin fondo, filas separadas por una línea `--pn-borde` y sin bordes verticales. La última columna lleva los botones: a la derecha si es un solo enlace, y con el título «Acciones» si hay varios |
| **Botón principal** | Fondo `--pn-rojo-oscuro`, texto blanco, negrita, totalmente redondo. Puede llevar un icono delante. Uno por tarjeta como máximo |
| **Botón secundario** | Fondo blanco, borde de 1 px en `--pn-borde`, totalmente redondo. En la cabecera de la página, sin fondo y con el borde en `--pn-texto` |
| **Enlace** | Texto en `--pn-rojo-oscuro` y negrita, con una flecha al final («Ver perfil →») |
| **Etiqueta (chip)** | Texto pequeño en negrita, fondo de color suave y totalmente redonda. Programa en lila, país en azul, dato neutro en crema |
| **Marca de tarea** | Círculo de 20 px. Hecha: relleno verde. Pendiente: borde gris. En curso: borde y punto rojos |
| **Barra de progreso por fases** | Un segmento por fase, sobre `--pn-borde`, relleno de verde según lo que lleva hecho |
| **Barra «¿Voy bien?»** | Línea con la franja normal (p25–p75) sombreada en verde claro y una marca roja en los días que lleva la clienta |
| **Aviso informativo** | Caja con fondo `--pn-amarillo`, esquinas de 12 px, icono y título en negrita |
| **Ventana de confirmación** | Antes de borrar algo: qué va a pasar y un botón que dice lo que hace («Borrar la fase») |
| **Columna por fase (tablero)** | Columna con el nombre de la fase y el número de clientas. Cada clienta es una tarjeta pequeña con una franja de color a la izquierda según su semáforo |
| **Menú lateral** | Ver la sección 5 |

### Estados que tiene que tener cada pantalla con datos

Las pantallas que piden datos a la API tienen que enseñar siempre estos tres estados, cada uno dentro de su tarjeta y con el mismo cuidado que el resto de la pantalla:

- **Cargando**: texto en gris («Cargando…»).
- **Error**: mensaje en `--pn-rojo-oscuro` con `role="alert"` y una frase que diga qué hacer.
- **Sin datos**: frase amable en gris («Todavía no hay clientas en esta fase»), nunca una tabla vacía.

### Cómo se enseña cada error

| Cuándo falla | Dónde sale | Qué dice |
| --- | --- | --- |
| **Al cargar una pantalla** | Tarjeta de error (`MensajeError`) en el sitio de los datos | «No se han podido cargar las fases. Vuelve a intentarlo recargando la página.» |
| **Al guardar un formulario** | Párrafo `alerta` encima de los botones, sin borrar lo escrito | Lo que explica la API («El nombre no puede estar vacío») o qué ha fallado y qué hacer |
| **Al hacer una acción** (borrar, ordenar, activar…) | Párrafo `alerta` encima de lo que se quería cambiar, que se queda como estaba | Igual que al guardar |
| **Al actualizar después de guardar** | Aviso amarillo (`SinActualizar`), y se sigue viendo lo de antes | «Tu cambio está guardado», qué no se ha podido actualizar y un botón para reintentarlo |
| **Al abrir un fichero** | Ventana sobre la pantalla (`VerFichero`) | Que no está disponible y qué hacer |

- Todos llevan `role="alert"`.
- Nunca se enseña un error técnico: ni la respuesta de la API tal cual, ni «Error 500», ni «Failed to fetch». El texto sale de `mensajeError` y, al cargar una pantalla, de `mensajeCarga` (`api/peticiones.ts`).
- Un fichero se abre siempre con `VerFichero`, nunca con un enlace directo a la API. Los enlaces a otras webs sí son enlaces normales.

### Lo mínimo que tiene que tener cada pantalla

Ninguna pantalla puede quedarse en «un título y una tabla». Como mínimo:

1. **Cabecera de página**: título (28 px, 800) y una línea en gris que explique para qué sirve la pantalla.
2. **Resumen arriba** cuando haya números que importen: los números principales con lo más relevante (por ejemplo, cuántas clientas hay y cuántas van fuera de plazo).
3. **Contenido dentro de tarjetas**, nunca suelto sobre el fondo crema.
4. **Información con contexto**: etiquetas de estado, semáforo, fechas en formato legible y comparación con lo normal. No columnas con códigos o identificadores internos (`id`, `crm_id`) que no le dicen nada a quien lo mira.
5. **Interacción visible**: las filas que se pueden abrir cambian de fondo al pasar el ratón (`--pn-crema`) y llevan una flecha `→` o un botón.
6. **Espacio generoso**: márgenes y separaciones de la sección 4. Mejor que respire a que quepa todo.

Ejemplo: una pantalla de países no sería una tabla con «Código ISO» y «Nombre». Serían tarjetas, una por país, con su nombre, cuántas clientas tienen ese país como destino y un botón para ver sus fases.

---

## 7. Colores de los estados

Cada estado del modelo de datos tiene siempre el mismo color, en todas las pantallas.

### Semáforo de plazos (comparado con `duracion_normal`)

| Situación | Color | Texto |
| --- | --- | --- |
| Dentro de lo normal (hasta el p75) | `--pn-verde` / `--pn-verde-oscuro` | «Va bien» |
| Por encima del p75 | `--pn-naranja` / `--pn-naranja-oscuro` | «Va lento» |
| Por encima del p90 | `--pn-rojo` / `--pn-rojo-oscuro` | «Necesita un empujón» |

### Tareas (`tarea_cliente.estado`)

| Estado | Cómo se ve |
| --- | --- |
| `pendiente` | Marca vacía con borde gris |
| `en_curso` | Marca con borde y punto rojos, y los días que lleva |
| `hecha` | Marca rellena de verde |
| `omitida` | Texto tachado en gris |

### Documentos (`documento.estado`)

| Estado | Etiqueta |
| --- | --- |
| `pendiente` | «Pendiente de revisar», fondo amarillo |
| `aceptado` | «Aceptado», texto verde oscuro |
| `rechazado` | «Hay que corregirlo», texto rojo oscuro |

### Clientas (`cliente.estado`)

| Estado | Etiqueta |
| --- | --- |
| `activa` | Fondo crema, texto verde oscuro y punto verde |
| `pausada` | Fondo amarillo |
| `colocada` | Fondo lila |
| `baja` | Fondo crema |

> El color nunca va solo: siempre se acompaña de un texto o un icono. Así se entiende aunque alguien no distinga bien los colores.

---

## 8. Cómo se escriben los textos

- En **español** y tuteando a la clienta («Tu próximo paso», «Llevas 9 días…»).
- Frases cortas y en positivo. Nada de lenguaje técnico ni de mensajes del sistema («Error 500»).
- Los botones dicen lo que hacen: «Abrir el directorio», no «Aceptar».
- Formatos:
  - Fechas: `03/10/2026`.
  - Duraciones: `9 d` en tablas y «9 días» en frases.
  - Dinero: `625 €` (con espacio antes del símbolo).
  - Porcentajes: `40 %` (con espacio).
- En las pantallas de prueba solo se usan **nombres inventados**, nunca datos reales de clientas.

---

## 9. Cómo se aplica en el código

Las variables se definen una sola vez en `frontend/src/index.css` y el resto de estilos las usan:

```css
:root {
  /* Marca */
  --pn-rojo: #e94a4a;
  --pn-crema: #f4f3eb;
  --pn-blanco: #ffffff;
  --pn-lila: #dfbcdb;
  --pn-amarillo: #f7e8c7;
  --pn-verde: #768f75;
  --pn-naranja: #ff751f;
  --pn-azul: #c9d7e5;
  --pn-gris: #706b5c;

  /* Apoyo para que el texto se lea bien */
  --pn-texto: #2e2b26;
  --pn-rojo-oscuro: #c5383a;
  --pn-verde-oscuro: #4f6b4e;
  --pn-naranja-oscuro: #a84800;
  --pn-borde: #e6e1d6;

  /* Formas */
  --pn-radio-tarjeta: 16px;
  --pn-radio-campo: 8px;
  --pn-radio-redondo: 999px;

  /* Tipografía */
  --pn-fuente-titulos: system-ui, 'Segoe UI', sans-serif;
  --pn-fuente-texto: system-ui, 'Segoe UI', sans-serif;
}
```

Ejemplo de uso:

```css
.tarjeta {
  padding: 16px;
  background: var(--pn-blanco);
  border: 1px solid var(--pn-borde);
  border-radius: var(--pn-radio-tarjeta);
}
```

Reglas:

- Nada de colores escritos a mano en los componentes: siempre `var(--pn-...)`.
- No se añaden librerías de componentes ni de estilos sin hablarlo antes con el equipo (ver `AGENTS.md`).
- Las pantallas actuales del esqueleto (Inicio y Países) y sus estilos (`frontend/src/index.css` y `App.css`) no siguen esta guía. Se rehacen con ella en la primera issue de pantallas, y no se usan como modelo para las nuevas.

---

## 10. Qué no hacer

- No tomar como modelo las pantallas del esqueleto (Inicio y Países).
- No dejar una tabla suelta en una página sin cabecera, tarjeta ni explicación.
- No usar el rojo de la marca para texto pequeño ni como fondo de botones con texto blanco.
- No usar más de un botón principal por tarjeta.
- No usar negro puro (`#000`) ni fondo blanco en toda la página.
- No enseñar un plazo sin compararlo con lo normal.
- No usar el color como única forma de dar información.
- No subir fuentes, logotipos ni imágenes de la empresa sin su permiso.
- No poner datos reales de clientas en capturas, ejemplos ni datos de prueba.

---

## 11. Pendiente de confirmar con la empresa

- Licencia web de las fuentes Hagrid y Object Sans.
- Logotipo en SVG (el texto «nómadas» va en letra manuscrita y no se debe imitar).
