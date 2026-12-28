#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl>=3.1"]
# ///
"""Importa Control-Temporal.xlsx (hoja Control) a Supabase en UNA transacción.

  uv run scripts/importar-planilla.py                 # dry-run: ejecuta todo y revierte
  uv run scripts/importar-planilla.py --aplicar       # confirma SOLO si la verificación pasa

Lee SUPABASE_PROJECT_REF y SUPABASE_ACCESS_TOKEN de .env.local sin imprimirlos.
La verificación (proyectos, cartera y Estado General de la planilla vs. v_projects) corre
dentro de la misma transacción; si algo no cuadra se revierte y se informa.
"""
from __future__ import annotations

import argparse
import json
import re
import secrets
import sys
import urllib.error
import urllib.request
from datetime import date, datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ENV = RAIZ / ".env.local"
ARCHIVO_DEFECTO = RAIZ.parent / "Control-Temporal.xlsx"
HOJA = "Control"
IVA = 0.19  # tasa legal fija en Chile; el cálculo oficial lo hace el trigger de la BD
ESTADO_DOC = {"ok": "ok", "pendiente": "pendiente", "n/a": "na"}  # "Rechazo" no se importa


class ErrorImportacion(Exception):
    """Dato de la planilla que impide importar (se informa completo al usuario)."""


# ───────────────────────── Lectura y mapeo (puro, sin red) ─────────────────────────
def normalizar_encabezado(valor: object) -> str:
    return re.sub(r"\s+", " ", str(valor or "")).strip()


def texto(valor: object) -> str | None:
    """Texto recortado; vacío → None. Números enteros sin '.0'."""
    if valor is None:
        return None
    if isinstance(valor, float) and valor.is_integer():
        return str(int(valor))
    s = str(valor).strip()
    return s or None


def entero(valor: object) -> int | None:
    if valor is None or (isinstance(valor, str) and not valor.strip()):
        return None
    return int(round(float(valor)))


def fecha_iso(valor: object) -> str | None:
    if valor is None or valor == "":
        return None
    if isinstance(valor, datetime):
        return valor.date().isoformat()
    if isinstance(valor, date):
        return valor.isoformat()
    return str(valor).strip()[:10]


def numero_factura(valor: object) -> str | None:
    """'Fact. # 729' → '729'. Si hay texto sin dígitos se informa (no se adivina)."""
    s = texto(valor)
    if s is None:
        return None
    m = re.search(r"\d+", s)
    if not m:
        raise ErrorImportacion(f"Factura sin número reconocible: {s!r}")
    return m.group(0)


def estado_doc(valor: object) -> tuple[str | None, bool]:
    """(código, es_rechazo). Vacío → (None, False)."""
    s = texto(valor)
    if s is None:
        return None, False
    if s.lower() == "rechazo":
        return None, True
    if s.lower() not in ESTADO_DOC:
        raise ErrorImportacion(f"Estado de documento desconocido: {s!r}")
    return ESTADO_DOC[s.lower()], False


def mapear_fila(fila: dict[str, object], estados_ejecucion: dict[str, str]) -> tuple[dict, list[str]]:
    """Convierte una fila de la planilla al formato de importación. Devuelve (registro, avisos)."""
    avisos: list[str] = []
    codigo = texto(fila.get("ID")) or ""
    if not re.fullmatch(r"GT-\d{4}-\d{3}", codigo):
        raise ErrorImportacion(f"ID con formato inválido: {codigo!r}")
    anio = entero(fila.get("Año"))
    if anio is None or f"-{anio}-" not in codigo:
        raise ErrorImportacion(f"{codigo}: el año ({anio}) no coincide con el código")
    cliente = texto(fila.get("Cliente"))
    nombre = texto(fila.get("Proyecto / descripción"))
    if not cliente or not nombre:
        raise ErrorImportacion(f"{codigo}: falta cliente o nombre del proyecto")

    cotizacion = texto(fila.get("Cotización"))
    oc = texto(fila.get("OC"))
    probe = texto(fila.get("Probe"))

    # Montos: con neto solo se envía el neto (el trigger calcula IVA y total).
    neto, total = entero(fila.get("Valor Neto")), entero(fila.get("Valor Total"))
    monto_manual, iva = False, None
    if neto is None:
        if total is None:
            raise ErrorImportacion(f"{codigo}: sin Valor Neto ni Valor Total")
        monto_manual = True
        neto = round(total / (1 + IVA))
        iva = total - neto

    # Ejecución
    etiqueta_ej = texto(fila.get("Estado Ejecución"))
    if etiqueta_ej is None:
        ejecucion = "pendiente"
    elif etiqueta_ej.lower() in estados_ejecucion:
        ejecucion = estados_ejecucion[etiqueta_ej.lower()]
    else:
        raise ErrorImportacion(f"{codigo}: Estado Ejecución desconocido: {etiqueta_ej!r}")

    # Factura
    n_factura = numero_factura(fila.get("Factura"))
    est_fact = (texto(fila.get("Estado Facturación")) or "").lower()
    tiene_factura = n_factura is not None or est_fact == "facturado"
    if n_factura is not None and est_fact != "facturado":
        raise ErrorImportacion(f"{codigo}: tiene factura {n_factura} pero Estado Facturación = {est_fact or 'vacío'}")
    pagado = (texto(fila.get("Estado Pago")) or "").lower() == "pagado"
    if tiene_factura and n_factura is None:
        avisos.append(f"{codigo}: facturado sin número de factura; se crea la factura con número vacío")

    # Overrides: solo si la planilla dice algo distinto de lo que la vista derivaría.
    derivado = {
        "cotizacion": "ok" if cotizacion else "pendiente",
        "oc": "ok" if (tiene_factura or oc) else "pendiente",
        "probe": "ok" if probe else "pendiente",
    }
    overrides: dict[str, str | None] = {}
    for clave, encabezado in (("cotizacion", "Estado Cotización"), ("oc", "Estado OC"), ("probe", "Estado Probe")):
        codigo_est, rechazo = estado_doc(fila.get(encabezado))
        if rechazo:
            avisos.append(f"{codigo}: {encabezado} = Rechazo (no se importa; la vista lo deriva por fecha)")
        overrides[clave] = codigo_est if codigo_est and codigo_est != derivado[clave] else None

    return (
        {
            "codigo": codigo,
            "anio": anio,
            "cliente": cliente,
            "nombre": nombre,
            "cotizacion_nro": cotizacion,
            "cotizacion_fecha": fecha_iso(fila.get("Fecha Cotización")),
            "plazo_oc_dias": entero(fila.get("Plazo OC (días)")),
            "oc": oc,
            "probe_nro": probe,
            "valor_neto": neto,
            "iva": iva,
            "valor_total": total if monto_manual else None,
            "valor_total_planilla": total,
            "monto_manual": monto_manual,
            "override_cotizacion": overrides["cotizacion"],
            "override_oc": overrides["oc"],
            "override_probe": overrides["probe"],
            "estado_ejecucion": ejecucion,
            "tiene_factura": tiene_factura,
            "factura_numero": n_factura,
            "factura_key": (n_factura or f"SIN-{codigo}") if tiene_factura else None,
            "estado_pago": "pagado" if pagado else "pendiente",
            "observaciones": texto(fila.get("Observaciones")),
            "estado_general_planilla": texto(fila.get("Estado General")),
        },
        avisos,
    )


def validar_conjunto(registros: list[dict]) -> None:
    """Reglas entre filas: códigos únicos, clientes únicos sin distinguir mayúsculas y pago coherente por factura."""
    errores: list[str] = []
    codigos = [r["codigo"] for r in registros]
    errores += [f"Código repetido: {c}" for c in sorted({c for c in codigos if codigos.count(c) > 1})]

    por_cliente: dict[str, set[str]] = {}
    for r in registros:
        por_cliente.setdefault(r["cliente"].lower(), set()).add(r["cliente"])
    errores += [f"Cliente escrito de varias formas: {sorted(v)}" for v in por_cliente.values() if len(v) > 1]

    pagos: dict[tuple[str, str], dict[str, list[str]]] = {}
    for r in registros:
        if r["tiene_factura"]:
            pagos.setdefault((r["cliente"].lower(), r["factura_key"]), {}).setdefault(r["estado_pago"], []).append(r["codigo"])
    for (cliente, key), por_estado in pagos.items():
        if len(por_estado) > 1:
            errores.append(f"Factura {key} ({cliente}) con estados de pago distintos: {por_estado}")
    if errores:
        raise ErrorImportacion("\n".join(errores))


def leer_planilla(ruta: Path, estados_ejecucion: dict[str, str]) -> tuple[list[dict], list[str]]:
    import openpyxl  # import tardío: las funciones puras se prueban sin la dependencia

    ws = openpyxl.load_workbook(ruta, data_only=True, read_only=True)[HOJA]
    filas = ws.iter_rows(values_only=True)
    encabezados = [normalizar_encabezado(c) for c in next(filas)]
    registros, avisos = [], []
    for valores in filas:
        fila = dict(zip(encabezados, valores))
        if not texto(fila.get("ID")):
            continue
        reg, av = mapear_fila(fila, estados_ejecucion)
        registros.append(reg)
        avisos += av
    validar_conjunto(registros)
    return registros, avisos


# ───────────────────────── SQL ─────────────────────────
def construir_sql(registros: list[dict], aplicar: bool, parcial: bool = False) -> str:
    """Un único bloque DO transaccional. Los datos viajan como JSON entre dollar-quotes de etiqueta aleatoria."""
    carga = json.dumps(
        {
            "filas": registros,
            "esp_proyectos": len(registros),
            "esp_suma": sum(r["valor_total_planilla"] or 0 for r in registros),
            "aplicar": aplicar,
            "parcial": parcial,
        },
        ensure_ascii=False,
    )
    tag_json = f"imp_{secrets.token_hex(8)}"
    tag_do = f"do_{secrets.token_hex(8)}"
    if f"${tag_json}$" in carga or f"${tag_do}$" in carga:
        raise ErrorImportacion("Colisión de etiqueta de dollar-quoting (reintentar)")

    cols = """x(codigo text, anio int, cliente text, nombre text, cotizacion_nro text, cotizacion_fecha date,
        plazo_oc_dias int, oc text, probe_nro text, valor_neto bigint, iva bigint, valor_total bigint,
        valor_total_planilla bigint, monto_manual boolean, override_cotizacion text, override_oc text,
        override_probe text, estado_ejecucion text, tiene_factura boolean, factura_numero text,
        factura_key text, estado_pago text, observaciones text, estado_general_planilla text)"""
    return f"""
do ${tag_do}$
declare
  j jsonb := ${tag_json}${carga}${tag_json}$::jsonb;
  v_clientes int; v_ocs int; v_facturas int; v_proyectos int;
  v_n bigint; v_suma bigint; v_overrides int; v_manual int;
  v_dif_estado jsonb; v_dif_total jsonb; v_res jsonb; v_ok boolean;
begin
  -- Importación idempotente: se omiten los proyectos que ya existen y se reutilizan clientes, OC y facturas.
  create temp table tmp_filas on commit drop as
    select x.* from jsonb_to_recordset(j->'filas') as {cols}
    where not exists (select 1 from public.projects p where p.codigo = x.codigo);

  insert into public.clients (nombre)
    select distinct on (lower(btrim(cliente))) cliente
    from tmp_filas order by lower(btrim(cliente)), cliente
  on conflict do nothing;
  get diagnostics v_clientes = row_count;

  insert into public.purchase_orders (client_id, numero)
    select distinct c.id, x.oc
    from tmp_filas x
    join public.clients c on lower(btrim(c.nombre)) = lower(btrim(x.cliente))
    where x.oc is not null
  on conflict (client_id, numero) do nothing;
  get diagnostics v_ocs = row_count;

  create temp table tmp_inv on commit drop as
    select c.id as client_id, f.factura_key, coalesce(ei.id, gen_random_uuid()) as invoice_id,
           f.factura_numero, f.estado_pago, (ei.id is not null) as existente
    from (select distinct on (x.cliente, x.factura_key) x.cliente, x.factura_key, x.factura_numero, x.estado_pago
          from tmp_filas x
          where x.tiene_factura order by x.cliente, x.factura_key) f
    join public.clients c on lower(btrim(c.nombre)) = lower(btrim(f.cliente))
    left join public.invoices ei on ei.client_id = c.id and ei.numero = f.factura_numero;
  insert into public.invoices (id, client_id, numero, estado_pago)
    select invoice_id, client_id, factura_numero, estado_pago::public.estado_pago from tmp_inv where not existente;
  get diagnostics v_facturas = row_count;

  insert into public.projects (codigo, anio, client_id, nombre, cotizacion_nro, cotizacion_fecha, plazo_oc_dias,
      purchase_order_id, probe_nro, valor_neto, iva, valor_total, monto_manual,
      override_cotizacion, override_oc, override_probe, estado_ejecucion, invoice_id, observaciones)
    select x.codigo, x.anio, c.id, x.nombre, x.cotizacion_nro, x.cotizacion_fecha, x.plazo_oc_dias,
           po.id, x.probe_nro, x.valor_neto, x.iva, x.valor_total, x.monto_manual,
           x.override_cotizacion::public.estado_doc, x.override_oc::public.estado_doc,
           x.override_probe::public.estado_doc, x.estado_ejecucion::public.estado_ejecucion,
           ti.invoice_id, x.observaciones
    from tmp_filas x
    join public.clients c on lower(btrim(c.nombre)) = lower(btrim(x.cliente))
    left join public.purchase_orders po on po.client_id = c.id and po.numero = x.oc
    left join tmp_inv ti on ti.client_id = c.id and ti.factura_key = x.factura_key
    order by x.codigo;
  get diagnostics v_proyectos = row_count;

  select count(*), coalesce(sum(valor_total), 0),
         count(*) filter (where override_cotizacion is not null or override_oc is not null or override_probe is not null),
         count(*) filter (where monto_manual)
    into v_n, v_suma, v_overrides, v_manual from public.projects
    where not (j->>'parcial')::boolean or codigo in (select e->>'codigo' from jsonb_array_elements(j->'filas') e);

  select coalesce(jsonb_agg(jsonb_build_object('codigo', v.codigo, 'planilla', x.estado_general_planilla,
                                               'sistema', sc.etiqueta) order by v.codigo), '[]'::jsonb)
    into v_dif_estado
    from public.v_projects v
    join public.status_catalog sc on sc.grupo = 'estado_general' and sc.codigo = v.estado_general
    join jsonb_to_recordset(j->'filas') as {cols} on x.codigo = v.codigo
    where sc.etiqueta is distinct from x.estado_general_planilla;

  select coalesce(jsonb_agg(jsonb_build_object('codigo', p.codigo, 'planilla', x.valor_total_planilla,
                                               'sistema', p.valor_total) order by p.codigo), '[]'::jsonb)
    into v_dif_total
    from public.projects p
    join jsonb_to_recordset(j->'filas') as {cols} on x.codigo = p.codigo
    where p.valor_total is distinct from x.valor_total_planilla;

  v_ok := v_n = (j->>'esp_proyectos')::bigint and v_suma = (j->>'esp_suma')::bigint
          and jsonb_array_length(v_dif_estado) = 0 and jsonb_array_length(v_dif_total) = 0;

  v_res := jsonb_build_object('ok', v_ok, 'aplicado', v_ok and (j->>'aplicar')::boolean,
    'clientes', v_clientes, 'ocs', v_ocs, 'facturas', v_facturas, 'proyectos', v_proyectos,
    'overrides', v_overrides, 'monto_manual', v_manual,
    'proyectos_bd', v_n, 'proyectos_esperados', (j->>'esp_proyectos')::bigint,
    'suma_bd', v_suma, 'suma_esperada', (j->>'esp_suma')::bigint,
    'dif_estado_general', v_dif_estado, 'dif_valor_total', v_dif_total);

  -- Dry-run o verificación fallida: la excepción revierte todo y transporta el resultado.
  if not v_ok or not (j->>'aplicar')::boolean then
    raise exception 'IMPORT_RESULT:%', v_res::text;
  end if;
end ${tag_do}$;
"""


# ───────────────────────── Management API ─────────────────────────
def cargar_env() -> dict[str, str]:
    datos: dict[str, str] = {}
    for linea in ENV.read_text().splitlines():
        linea = linea.strip()
        if linea and not linea.startswith("#") and "=" in linea:
            k, v = linea.split("=", 1)
            datos[k.strip()] = v.strip().strip('"').strip("'")
    return datos


def consulta(env: dict[str, str], sql: str) -> tuple[int, str]:
    """Devuelve (http_status, cuerpo). Nunca imprime credenciales."""
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{env['SUPABASE_PROJECT_REF']}/database/query",
        data=json.dumps({"query": sql}).encode(),
        headers={
            "Authorization": f"Bearer {env['SUPABASE_ACCESS_TOKEN']}",
            "Content-Type": "application/json",
            "User-Agent": "curl/8",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def extraer_resultado(cuerpo: str) -> dict | None:
    """Obtiene el JSON que el bloque DO transporta en el mensaje de la excepción IMPORT_RESULT."""
    try:
        msg = json.loads(cuerpo).get("message", "")
    except (json.JSONDecodeError, AttributeError):
        msg = cuerpo
    m = re.search(r"IMPORT_RESULT:(\{.*\})", msg, re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(1))
    except json.JSONDecodeError:
        return None


def mostrar(res: dict) -> None:
    print(f"  Clientes: {res['clientes']}   OC: {res['ocs']}   Facturas: {res['facturas']}   Proyectos: {res['proyectos']}")
    print(f"  Overrides: {res['overrides']}   Monto manual: {res['monto_manual']}")
    print(f"  Proyectos en BD: {res['proyectos_bd']} (esperados {res['proyectos_esperados']})")
    print(f"  Cartera en BD:   {res['suma_bd']:,} (esperada {res['suma_esperada']:,})".replace(",", "."))
    for clave, titulo in (("dif_estado_general", "Estado General"), ("dif_valor_total", "Valor Total")):
        difs = res[clave]
        print(f"  Diferencias de {titulo}: {len(difs)}")
        for d in difs:
            print(f"    - {d['codigo']}: planilla={d['planilla']!r} sistema={d['sistema']!r}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--archivo", type=Path, default=ARCHIVO_DEFECTO)
    ap.add_argument("--aplicar", action="store_true", help="confirma la transacción si la verificación pasa")
    ap.add_argument("--codigos", help="importa solo estos proyectos (códigos separados por coma)")
    ap.add_argument("--ultimo", action="store_true", help="importa solo el proyecto más reciente (mayor año y correlativo)")
    args = ap.parse_args()

    env = cargar_env()
    if not (env.get("SUPABASE_PROJECT_REF") and env.get("SUPABASE_ACCESS_TOKEN")):
        print("Faltan SUPABASE_PROJECT_REF o SUPABASE_ACCESS_TOKEN en .env.local")
        return 1

    # Etiquetas de Estado Ejecución desde el catálogo (no hardcodeadas)
    st, cuerpo = consulta(env, "select codigo, etiqueta from public.status_catalog where grupo = 'estado_ejecucion'")
    if st != 201 and st != 200:
        print(f"No se pudo leer status_catalog (HTTP {st})")
        return 1
    estados = {f["etiqueta"].lower(): f["codigo"] for f in json.loads(cuerpo)}

    try:
        registros, avisos = leer_planilla(args.archivo, estados)
    except ErrorImportacion as e:
        print(f"ERROR en la planilla:\n{e}")
        return 1
    print(f"Planilla: {len(registros)} proyectos leídos de {args.archivo.name}")
    if args.codigos:
        pedidos = {c.strip().upper() for c in args.codigos.split(",") if c.strip()}
        faltan = pedidos - {r["codigo"] for r in registros}
        if faltan:
            print(f"Códigos que no están en la planilla: {sorted(faltan)}")
            return 1
        registros = [r for r in registros if r["codigo"] in pedidos]
        print(f"  Modo --codigos: {len(registros)} proyectos")
    if args.ultimo:
        registros = [max(registros, key=lambda r: r["codigo"])]  # GT-AAAA-NNN ordena por año y correlativo
        print(f"  Modo --ultimo: solo {registros[0]['codigo']} ({registros[0]['cliente']})")
    for a in avisos:
        print(f"  aviso: {a}")

    st, cuerpo = consulta(env, construir_sql(registros, args.aplicar, parcial=args.ultimo or bool(args.codigos)))
    res = extraer_resultado(cuerpo)
    if res is None and st in (200, 201):
        # Aplicado sin excepción: releer la verificación final
        st2, c2 = consulta(env, "select count(*) as n, coalesce(sum(valor_total),0) as suma from public.projects")
        print(f"IMPORTACIÓN APLICADA. Verificación posterior: {c2}")
        return 0
    if res is None:
        print(f"Fallo de la importación (HTTP {st}). Detalle:")
        try:
            print(json.loads(cuerpo).get("message", cuerpo)[:600])
        except json.JSONDecodeError:
            print(cuerpo[:600])
        return 1

    modo = "APLICAR (verificación fallida → revertido)" if args.aplicar and not res["ok"] else "DRY-RUN (revertido)"
    print(f"\nResultado {modo}:")
    mostrar(res)
    print("\nVerificación:", "OK" if res["ok"] else "NO CUADRA")
    return 0 if res["ok"] else 2


if __name__ == "__main__":
    sys.exit(main())
