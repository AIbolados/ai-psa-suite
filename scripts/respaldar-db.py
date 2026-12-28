#!/usr/bin/env python3
"""Respaldo lógico del Supabase real del ERP antes de aplicar cambios de esquema.

Guarda, en una carpeta FUERA del repositorio (por defecto ../backups/erp-<fecha>/):
  - datos.json:     filas de todas las tablas de los esquemas public y storage (metadatos)
  - esquema.json:   columnas, políticas RLS, triggers y funciones del esquema public/private
  - migraciones.json: versiones aplicadas
Requiere SUPABASE_ACCESS_TOKEN (entorno o .env.local). Nunca imprime credenciales ni datos:
solo cantidades de filas. Los archivos contienen datos del negocio: no se versionan.

Uso:  python3 scripts/respaldar-db.py [carpeta_destino]
"""
import json
import os
import re
import stat
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ENV = RAIZ / ".env.local"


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
        sys.exit("Sin SUPABASE_ACCESS_TOKEN: no se respalda nada.")
    url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    ref = (urllib.parse.urlparse(url).hostname or "").split(".")[0]
    if not re.fullmatch(r"[a-z0-9]{20}", ref):
        sys.exit("No se pudo obtener el ref del proyecto desde NEXT_PUBLIC_SUPABASE_URL.")
    return token, ref


def consulta(token: str, ref: str, sql: str):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{ref}/database/query",
        data=json.dumps({"query": sql}).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "respaldar-db/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"Falló (HTTP {e.code}): {e.read().decode()[:200]}")


def escribir(ruta: Path, obj) -> None:
    ruta.write_text(json.dumps(obj, ensure_ascii=False, default=str), encoding="utf-8")
    ruta.chmod(stat.S_IRUSR | stat.S_IWUSR)  # solo el dueño


def main() -> int:
    token, ref = configuracion()
    destino = Path(sys.argv[1]) if len(sys.argv) > 1 else RAIZ.parent / "backups" / f"erp-{datetime.now():%Y%m%d-%H%M%S}"
    if RAIZ in destino.resolve().parents or destino.resolve() == RAIZ:
        sys.exit("El destino debe estar fuera del repositorio.")
    destino.mkdir(parents=True, exist_ok=True)
    destino.chmod(stat.S_IRWXU)

    tablas = [
        f["tabla"]
        for f in consulta(
            token, ref,
            "select table_schema || '.' || table_name as tabla from information_schema.tables "
            "where table_type = 'BASE TABLE' and table_schema in ('public', 'private') order by 1",
        )
    ]
    datos: dict[str, list] = {}
    for t in tablas:
        esquema, nombre = t.split(".")
        filas = consulta(token, ref, f'select coalesce(jsonb_agg(x), \'[]\'::jsonb) as filas from "{esquema}"."{nombre}" x')
        datos[t] = filas[0]["filas"]
        print(f"  {t}: {len(datos[t])} filas")
    escribir(destino / "datos.json", datos)

    esquema = {
        "columnas": consulta(token, ref, "select table_schema, table_name, column_name, data_type, is_nullable, column_default "
                                         "from information_schema.columns where table_schema in ('public','private') order by 1,2,ordinal_position"),
        "politicas": consulta(token, ref, "select schemaname, tablename, policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public'"),
        "triggers": consulta(token, ref, "select event_object_table, trigger_name, action_timing, event_manipulation from information_schema.triggers where trigger_schema = 'public'"),
        "funciones": consulta(token, ref, "select n.nspname, p.proname, pg_get_functiondef(p.oid) as definicion from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private')"),
    }
    escribir(destino / "esquema.json", esquema)
    escribir(destino / "migraciones.json", consulta(token, ref, "select version, name from supabase_migrations.schema_migrations order by version"))

    print(f"Respaldo listo: {len(tablas)} tablas, {sum(len(v) for v in datos.values())} filas -> {destino}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
