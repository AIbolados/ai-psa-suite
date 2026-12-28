#!/usr/bin/env python3
"""Define la contraseña de un usuario existente sin depender del correo.

Pide la contraseña por teclado (sin eco; nunca se imprime ni se guarda). Usa la misma política
que la app: mínimo 7, con mayúscula, minúscula, número y signo. Las llaves se leen de .env.local.

Uso:  python3 scripts/definir-clave.py correo@dominio.cl
"""
import getpass
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ENV = Path(__file__).resolve().parent.parent / ".env.local"
MIN_LARGO = 7


def cargar_env() -> dict[str, str]:
    datos: dict[str, str] = {}
    for linea in ENV.read_text().splitlines():
        linea = linea.strip()
        if linea and not linea.startswith("#") and "=" in linea:
            k, v = linea.split("=", 1)
            datos[k.strip()] = v.strip().strip('"').strip("'")
    return datos


def motivo_invalida(pw: str) -> str | None:
    if len(pw) < MIN_LARGO:
        return f"debe tener al menos {MIN_LARGO} caracteres"
    if len(pw) > 72:
        return "debe tener como máximo 72 caracteres"
    if not any(c.islower() for c in pw):
        return "falta una minúscula"
    if not any(c.isupper() for c in pw):
        return "falta una mayúscula"
    if not any(c.isdigit() for c in pw):
        return "falta un número"
    if all(c.isalnum() for c in pw):
        return "falta un signo (por ejemplo ! # $ %)"
    return None


def api(url: str, llave: str, metodo: str, ruta: str, cuerpo: dict | None = None):
    req = urllib.request.Request(
        f"{url}{ruta}",
        data=json.dumps(cuerpo).encode() if cuerpo is not None else None,
        headers={"apikey": llave, "Authorization": f"Bearer {llave}", "Content-Type": "application/json"},
        method=metodo,
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def main() -> int:
    if len(sys.argv) != 2:
        print("Uso: python3 scripts/definir-clave.py correo@dominio.cl")
        return 1
    email = sys.argv[1].strip().lower()
    env = cargar_env()
    url, llave = env.get("NEXT_PUBLIC_SUPABASE_URL"), env.get("SUPABASE_SECRET_KEY")
    if not (url and llave):
        print("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SECRET_KEY en .env.local")
        return 1

    try:
        usuarios = api(url, llave, "GET", "/auth/v1/admin/users?per_page=200")["users"]
        uid = next((u["id"] for u in usuarios if (u.get("email") or "").lower() == email), None)
        if not uid:
            print(f"  {email}: no existe (créalo primero con crear-usuarios.py)")
            return 1
        pw = getpass.getpass(f"Nueva contraseña para {email}: ")
        motivo = motivo_invalida(pw)
        if motivo:
            print(f"  Rechazada: {motivo}.")
            return 1
        if pw != getpass.getpass("Repítela: "):
            print("  No coinciden.")
            return 1
        api(url, llave, "PUT", f"/auth/v1/admin/users/{urllib.parse.quote(uid)}", {"password": pw, "email_confirm": True})
    except urllib.error.HTTPError as e:
        print(f"  Error HTTP {e.code} al hablar con Supabase Auth")
        return 1
    print(f"  {email}: contraseña definida. Ya puedes ingresar.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
