"""Genera la documentación del modelo de datos a partir de la base de datos LOCAL.

Lee el catálogo de PostgreSQL (tablas, columnas, claves, restricciones y los
COMMENT ON de cada script) y escribe en docs/modelo-de-datos/:

    diccionario.md   cada tabla con sus campos, tipos, claves y restricciones

Así la documentación sale siempre del modelo real y no hay que mantenerla a
mano. Vuelve a ejecutarlo cada vez que cambie algún script de data/db/init/.

Requisitos: la base de datos levantada con `docker compose up -d --wait`.

Uso (desde la raíz del repositorio):
    python data/db/generar_docs.py
"""

import json
import re
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DESTINO = RAIZ / "docs" / "modelo-de-datos"

# Bloques del modelo, en el orden de los scripts de data/db/init/. Si se crea
# una tabla nueva y no se añade aquí, el script falla para que no se olvide.
BLOQUES = {
    "Catálogos": ["pais", "programa", "hito"],
    "Usuarios y clientas": ["usuario", "cliente", "cliente_contacto"],
    "Recorridos": ["contenido", "fase", "paso", "faq", "perfil", "perfil_fase"],
    "Seguimiento": ["asignacion", "tarea_cliente", "documento"],
    "Plazos": ["historico_paso", "duracion_normal"],
}

# Una sola consulta que devuelve todo el catálogo como JSON.
CONSULTA = """
SELECT json_build_object(
  'tablas', (
    SELECT json_agg(json_build_object(
      'nombre', c.relname,
      'descripcion', obj_description(c.oid, 'pg_class'),
      'columnas', (
        SELECT json_agg(json_build_object(
          'nombre', a.attname,
          'tipo', format_type(a.atttypid, a.atttypmod),
          'nulo', NOT a.attnotnull,
          'defecto', pg_get_expr(d.adbin, d.adrelid),
          'identidad', a.attidentity <> '',
          'descripcion', col_description(c.oid, a.attnum)
        ) ORDER BY a.attnum)
        FROM pg_attribute AS a
        LEFT JOIN pg_attrdef AS d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
      ),
      'restricciones', (
        SELECT json_agg(json_build_object(
          'nombre', k.conname,
          'tipo', k.contype,
          'columnas', (
            SELECT json_agg(a.attname ORDER BY u.orden)
            FROM unnest(k.conkey) WITH ORDINALITY AS u (attnum, orden)
            JOIN pg_attribute AS a ON a.attrelid = k.conrelid AND a.attnum = u.attnum
          ),
          'referencia', k.confrelid::regclass::text,
          'definicion', pg_get_constraintdef(k.oid)
        ) ORDER BY k.contype, k.conname)
        FROM pg_constraint AS k
        WHERE k.conrelid = c.oid
      ),
      'indices_unicos', (
        SELECT json_agg(pg_get_indexdef(i.indexrelid) ORDER BY 1)
        FROM pg_index AS i
        WHERE i.indrelid = c.oid AND i.indisunique AND NOT i.indisprimary
          AND NOT EXISTS (SELECT 1 FROM pg_constraint AS k WHERE k.conindid = i.indexrelid)
      )
    ))
    FROM pg_class AS c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
  )
)
"""

PSQL = [
    "docker",
    "compose",
    "exec",
    "-T",
    "db",
    "sh",
    "-c",
    'psql -v ON_ERROR_STOP=1 -X -q -t -A -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
]


def leer_catalogo() -> dict[str, dict]:
    """Devuelve las tablas de la base de datos, por nombre."""
    resultado = subprocess.run(
        PSQL, input=CONSULTA, capture_output=True, text=True, encoding="utf-8", cwd=RAIZ
    )
    if resultado.returncode != 0:
        sys.exit(
            "No se ha podido leer la base de datos. ¿Está levantada con "
            f"`docker compose up -d --wait`?\n{resultado.stderr}"
        )
    tablas = {t["nombre"]: t for t in json.loads(resultado.stdout)["tablas"]}

    en_bloques = {t for bloque in BLOQUES.values() for t in bloque}
    sin_bloque = sorted(set(tablas) - en_bloques)
    sobran = sorted(en_bloques - set(tablas))
    if sin_bloque or sobran:
        sys.exit(
            "BLOQUES no coincide con la base de datos.\n"
            f"  Tablas sin bloque: {sin_bloque}\n  Tablas que no existen: {sobran}"
        )
    return tablas


def celda(texto: str | None) -> str:
    """Escapa un texto para meterlo en una celda de una tabla Markdown."""
    return (texto or "").replace("|", "\\|").replace("\n", " ")


def legible(definicion: str) -> str:
    """Pasa un CHECK de PostgreSQL a algo más fácil de leer:
    CHECK ((estado = ANY (ARRAY['a'::text, 'b'::text]))) → estado ∈ {'a', 'b'}."""
    texto = re.sub(r"::[a-z ]+(\[\])?", "", definicion)
    texto = re.sub(r"^CHECK \((.*)\)$", r"\1", texto)
    texto = re.sub(r"(\w+) = ANY \(ARRAY\[(.*?)\]\)", r"\1 ∈ {\2}", texto)
    while texto.startswith("(") and texto.endswith(")"):
        # Quita paréntesis exteriores solo si envuelven toda la expresión.
        nivel = 0
        for i, caracter in enumerate(texto):
            nivel += {"(": 1, ")": -1}.get(caracter, 0)
            if nivel == 0 and i < len(texto) - 1:
                break
        else:
            texto = texto[1:-1]
            continue
        break
    return texto


def claves_de(tabla: dict) -> dict[str, list[str]]:
    """Marca de cada columna: PK, FK → tabla, UQ."""
    marcas: dict[str, list[str]] = {}
    for r in tabla["restricciones"] or []:
        columnas = r["columnas"] or []
        if r["tipo"] == "p":
            for c in columnas:
                marcas.setdefault(c, []).append("PK")
        elif r["tipo"] == "f":
            for c in columnas:
                marcas.setdefault(c, []).append(f"FK → `{r['referencia']}`")
        elif r["tipo"] == "u" and len(columnas) == 1:
            marcas.setdefault(columnas[0], []).append("UQ")
    return marcas


def reglas_de(tabla: dict) -> list[str]:
    """Restricciones que no caben en la columna de claves: CHECK, únicos de
    varias columnas, índices únicos y qué pasa al borrar la fila referenciada."""
    reglas = []
    for r in tabla["restricciones"] or []:
        columnas = r["columnas"] or []
        if r["tipo"] == "c":
            reglas.append(f"`{legible(r['definicion'])}`")
        elif r["tipo"] == "u" and len(columnas) > 1:
            reglas.append(f"`{r['definicion']}`")
        elif r["tipo"] == "p" and len(columnas) > 1:
            reglas.append(f"Clave primaria compuesta: `{r['definicion']}`")
        elif r["tipo"] == "f" and "ON DELETE" in r["definicion"]:
            accion = r["definicion"].split("ON DELETE ", 1)[1]
            reglas.append(
                f"Al borrar la fila de `{r['referencia']}`: `{accion}` en "
                f"`{', '.join(columnas)}`"
            )
    for indice in tabla["indices_unicos"] or []:
        reglas.append(f"Índice único: `{indice.split(' USING btree ', 1)[-1]}`")
    return reglas


def generar_diccionario(tablas: dict[str, dict]) -> str:
    lineas = [
        "# Diccionario de datos",
        "",
        "<!-- Generado con data/db/generar_docs.py. No lo edites a mano. -->",
        "",
        f"{len(tablas)} tablas en PostgreSQL 18, agrupadas por bloques. Claves: "
        "**PK** clave primaria, **FK** clave foránea, **UQ** valor único.",
        "",
    ]
    for bloque, nombres in BLOQUES.items():
        lineas.append(
            f"- **{bloque}:** " + ", ".join(f"[`{n}`](#{n})" for n in nombres)
        )
    lineas.append("")

    for bloque, nombres in BLOQUES.items():
        lineas += [f"## {bloque}", ""]
        for nombre in nombres:
            tabla = tablas[nombre]
            marcas = claves_de(tabla)
            lineas += [
                f"### {nombre}",
                "",
                celda(tabla["descripcion"]) or "_Sin descripción._",
                "",
                "| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |",
                "|---|---|---|---|---|---|",
            ]
            for c in tabla["columnas"]:
                defecto = "identidad" if c["identidad"] else c["defecto"]
                lineas.append(
                    f"| `{c['nombre']}` | {c['tipo']} | {'sí' if c['nulo'] else 'no'} | "
                    f"{f'`{celda(defecto)}`' if defecto else ''} | "
                    f"{', '.join(marcas.get(c['nombre'], []))} | {celda(c['descripcion'])} |"
                )
            reglas = reglas_de(tabla)
            if reglas:
                lineas += ["", "**Reglas:**", ""] + [f"- {celda(r)}" for r in reglas]
            lineas.append("")
    return "\n".join(lineas)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    tablas = leer_catalogo()
    DESTINO.mkdir(parents=True, exist_ok=True)
    (DESTINO / "diccionario.md").write_text(
        generar_diccionario(tablas), encoding="utf-8", newline="\n"
    )
    print(f"Escrito docs/modelo-de-datos/diccionario.md ({len(tablas)} tablas).")


if __name__ == "__main__":
    main()
