#!/usr/bin/env python3
"""Crea los usuarios admin iniciales y les envía el correo para que ellos definan su contraseña.

- Lee ADMIN_EMAILS, NEXT_PUBLIC_APP_URL y las llaves desde .env.local (nunca las imprime).
- Si el usuario no existe lo crea (confirmado, rol admin, contraseña aleatoria descartada).
- Si ya existe, no lo modifica. En ambos casos envía el correo de definición de contraseña
  (sirve también para "resetear": basta volver a ejecutarlo).

Uso:  python3 scripts/crear-usuarios.py [correo ...]   (sin argumentos: todos los de ADMIN_EMAILS)
"""
import json
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path

ENV = Path(__file__).resolve().parent.parent / ".env.local"


def cargar_env() -> dict[str, str]:
    datos: dict[str, str] = {}
    for linea in ENV.read_text().splitlines():
        linea = linea.strip()
        if linea and not linea.startswith("#") and "=" in linea:
            k, v = linea.split("=", 1)
            datos[k.strip()] = v.strip().strip('"').strip("'")
    return datos


def post(url: str, llave: str, ruta: str, cuerpo: dict) -> tuple[int, str]:
    req = urllib.request.Request(
        f"{url}{ruta}",
        data=json.dumps(cuerpo).encode(),
        headers={"apikey": llave, "Authorization": f"Bearer {llave}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, ""
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")


def main() -> int:
    env = cargar_env()
    url, llave = env.get("NEXT_PUBLIC_SUPABASE_URL"), env.get("SUPABASE_SECRET_KEY")
    app = env.get("NEXT_PUBLIC_APP_URL")
    correos = [c.strip().lower() for c in env.get("ADMIN_EMAILS", "").split(",") if c.strip()]
    if sys.argv[1:]:
        pedidos = {c.lower() for c in sys.argv[1:]}
        correos = [c for c in correos if c in pedidos]
    if not (url and llave and app and correos):
        print("Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, NEXT_PUBLIC_APP_URL o ADMIN_EMAILS en .env.local (o el correo pedido no está en ADMIN_EMAILS)")
        return 1

    for email in correos:
        # Contraseña aleatoria que nadie ve: el usuario define la suya desde el correo.
        estado, cuerpo = post(
            url, llave, "/auth/v1/admin/users",
            {"email": email, "password": secrets.token_urlsafe(32), "email_confirm": True,
             "app_metadata": {"role": "admin"}},
        )
        if estado in (200, 201):
            resultado = "creado"
        elif estado == 422 and "already" in cuerpo.lower():
            resultado = "ya existía"
        else:
            print(f"  {email}: error HTTP {estado} al crear")
            continue

        estado, _ = post(url, llave, f"/auth/v1/recover?redirect_to={app}/establecer-clave", {"email": email})
        print(f"  {email}: {resultado}; correo " + ("enviado" if estado == 200 else f"NO enviado (HTTP {estado})"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
