#!/usr/bin/env python3
"""Genera src/lib/database.types.ts desde el esquema public de Supabase (Management API).

Lee SUPABASE_PROJECT_REF y SUPABASE_ACCESS_TOKEN de .env.local sin imprimirlos.
Ejecutar después de cada migración:  python3 scripts/generar-tipos.py
"""
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ENV = RAIZ / ".env.local"
SALIDA = RAIZ / "src" / "lib" / "database.types.ts"


def cargar_env() -> dict[str, str]:
    datos: dict[str, str] = {}
    for linea in ENV.read_text().splitlines():
        linea = linea.strip()
        if linea and not linea.startswith("#") and "=" in linea:
            k, v = linea.split("=", 1)
            datos[k.strip()] = v.strip().strip('"').strip("'")
    return datos


def main() -> int:
    env = cargar_env()
    ref, token = env.get("SUPABASE_PROJECT_REF"), env.get("SUPABASE_ACCESS_TOKEN")
    if not (ref and token):
        print("Faltan SUPABASE_PROJECT_REF o SUPABASE_ACCESS_TOKEN en .env.local")
        return 1
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{ref}/types/typescript?included_schemas=public",
        headers={"Authorization": f"Bearer {token}", "User-Agent": "curl/8"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            tipos = json.load(r)["types"]
    except urllib.error.HTTPError as e:
        print(f"Error HTTP {e.code} al generar tipos")
        return 1
    SALIDA.write_text("// Generado por scripts/generar-tipos.py: no editar a mano.\n" + tipos)
    print(f"Escrito {SALIDA.relative_to(RAIZ)} ({len(tipos.splitlines())} líneas)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
