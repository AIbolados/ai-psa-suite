#!/usr/bin/env python3
"""Aplica una migración SQL de supabase/migrations/ al proyecto Supabase real.

Requiere SUPABASE_ACCESS_TOKEN (entorno o .env.local); sin token no hace nada. Usa la Management API,
ejecuta la migración y su registro en supabase_migrations.schema_migrations en una sola transacción,
y omite las versiones ya aplicadas. Nunca imprime el token ni valores de .env.

Uso:
  python3 scripts/aplicar-migracion.py supabase/migrations/20261028130000_storage_paths.sql
  python3 scripts/aplicar-migracion.py --verificar     # solo lista las versiones aplicadas
"""
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ENV = RAIZ / ".env.local"
MIGRACIONES = RAIZ / "supabase" / "migrations"
NOMBRE = re.compile(r"^(\d{14})_([a-z0-9_]+)\.sql$")


def cargar_env() -> dict[str, str]:
    datos: dict[str, str] = {}
    if ENV.exists():
        for linea in ENV.read_text().splitlines():
            linea = linea.strip()
            if linea and not linea.startswith("#") and "=" in linea:
                k, v = linea.split("=", 1)
                datos[k.strip()] = v.strip().strip('"').strip("'")
    return datos


def configuracion() -> tuple[str, str]:
    env = cargar_env()
    token = os.environ.get("SUPABASE_ACCESS_TOKEN") or env.get("SUPABASE_ACCESS_TOKEN")
    if not token:
        sys.exit("Sin SUPABASE_ACCESS_TOKEN: no se aplica nada.")
    url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    ref = (urllib.parse.urlparse(url).hostname or "").split(".")[0]
    if not re.fullmatch(r"[a-z0-9]{20}", ref):
        sys.exit("No se pudo obtener el ref del proyecto desde NEXT_PUBLIC_SUPABASE_URL.")
    return token, ref


def consulta(token: str, ref: str, sql: str):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{ref}/database/query",
        data=json.dumps({"query": sql}).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "aplicar-migracion/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"Falló (HTTP {e.code}): {e.read().decode()[:300]}")


def main() -> int:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    token, ref = configuracion()
    aplicadas = {f["version"] for f in consulta(token, ref, "select version from supabase_migrations.schema_migrations")}

    if sys.argv[1] == "--verificar":
        print("Versiones aplicadas:", ", ".join(sorted(aplicadas)) or "(ninguna)")
        return 0

    archivo = Path(sys.argv[1]).resolve()
    m = NOMBRE.match(archivo.name)
    if archivo.parent != MIGRACIONES or not m or not archivo.is_file():
        sys.exit("La migración debe ser un archivo supabase/migrations/<14 dígitos>_<nombre>.sql")
    version, nombre = m.groups()
    if version in aplicadas:
        print(f"{version}_{nombre} ya estaba aplicada; sin cambios.")
        return 0
    anteriores = sorted(v for v in (p.name[:14] for p in MIGRACIONES.glob("*.sql")) if v < version and v not in aplicadas)
    if anteriores:
        sys.exit(f"Hay migraciones anteriores sin aplicar: {', '.join(anteriores)}. Aplícalas primero.")

    sql = archivo.read_text(encoding="utf-8")
    registro = f"insert into supabase_migrations.schema_migrations (version, name) values ('{version}', '{nombre}');"
    consulta(token, ref, f"begin;\n{sql}\n{registro}\ncommit;")
    print(f"Aplicada {version}_{nombre}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
