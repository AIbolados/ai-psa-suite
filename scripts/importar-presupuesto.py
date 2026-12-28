#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl>=3.1"]
# ///
"""Importa las partidas de un presupuesto (hoja "Itemizado…") a project_items de un proyecto.

  uv run scripts/importar-presupuesto.py ARCHIVO.xlsx --solo-leer                       # solo lee y muestra, sin red
  uv run scripts/importar-presupuesto.py ARCHIVO.xlsx --proyecto GT-2026-045            # dry-run: ejecuta y revierte
  uv run scripts/importar-presupuesto.py ARCHIVO.xlsx --proyecto GT-2026-045 --aplicar  # confirma
  (--reemplazar borra antes las partidas que el proyecto ya tenga)

Cada partida se guarda como costo unitario NETO (el "Precio Unitario" del itemizado es el costo directo; el margen
y el costo de oficina se calculan aparte y no se importan). La sección del presupuesto queda en `notas` y se crea como etapa del proyecto (avance por ítem).
Usa SUPABASE_ACCESS_TOKEN de .env.local sin imprimirlo. También informa si el "Costo directo Total" declarado
en la planilla no coincide con la suma de las partidas.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import re
import sys
import unicodedata
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

SIN_SECCION = "Sin sección"
RAIZ = Path(__file__).resolve().parent.parent
CODIGO_PROYECTO = re.compile(r"^GT-\d{4}-\d{3}$")
UNIDADES = {
    "c/u": "un", "cu": "un", "c": "un", "u": "un", "un": "un", "unidad": "un", "unidades": "un",
    "m": "m", "mt": "m", "mts": "m", "metro": "m", "metros": "m",
    "kg": "kg", "gl": "gl", "global": "gl", "hh": "hh", "caja": "caja", "cajas": "caja", "rollo": "rollo", "rollos": "rollo",
}


class ErrorPresupuesto(Exception):
    """Dato del presupuesto que impide importar."""


@dataclass
class Partida:
    seccion: str
    codigo: str | None
    descripcion: str
    unidad: str
    categoria: str
    cantidad: Decimal
    costo_unitario: Decimal
    total_declarado: Decimal | None

    @property
    def valor(self) -> int:
        return int((self.cantidad * self.costo_unitario).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


@dataclass
class Presupuesto:
    partidas: list[Partida] = field(default_factory=list)
    subtotales: dict[str, int] = field(default_factory=dict)  # sección → "Valor Neto Ítem" declarado
    directo_declarado: int | None = None
    neto_declarado: int | None = None
    omitidas: list[str] = field(default_factory=list)  # filas con cantidad 0
    avisos: list[str] = field(default_factory=list)


# ───────────────────────── Lectura (pura, sin red) ─────────────────────────
def _norm(v: object) -> str:
    t = unicodedata.normalize("NFKD", str(v or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", t).strip().lower()


def _num(v: object) -> Decimal | None:
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float, Decimal)):
        return Decimal(str(v))
    return None


def _codigo(v: object) -> str | None:
    if v is None or str(v).strip() == "":
        return None
    t = str(v).strip()
    return t.rstrip(".") if re.fullmatch(r"\d+\.?", t) else t


def categoria_de(seccion: str) -> str:
    s = _norm(seccion)
    if "instalacion" in s or "mano de obra" in s:
        return "mano_obra"
    if "otros gastos" in s or "traslado" in s or "viatico" in s:
        return "transporte"
    return "material"


def _columnas(filas: list[list[object]]) -> tuple[int, dict[str, int]]:
    for i, fila in enumerate(filas):
        cols = {_norm(v): j for j, v in enumerate(fila) if v is not None}
        if "item" in cols and "descripcion de partidas" in cols:
            pedidas = {"item": "item", "desc": "descripcion de partidas", "unidad": "unidad", "cant": "cantidad",
                       "precio": "precio unitario ($)", "total": "precio total ($)"}
            faltan = [n for n in pedidas.values() if n not in cols]
            if faltan:
                raise ErrorPresupuesto(f"Faltan columnas en el encabezado: {', '.join(faltan)}")
            return i, {k: cols[n] for k, n in pedidas.items()}
    raise ErrorPresupuesto('No se encontró el encabezado "Ítem / Descripción de Partidas".')


def parsear(filas: list[list[object]]) -> Presupuesto:
    """`filas`: valores por columna (índice 0 = columna A) de toda la hoja."""
    inicio, c = _columnas(filas)
    pres = Presupuesto()
    seccion = SIN_SECCION
    cola = False  # tras "Costo directo Total" vienen margen y costo de oficina: no son partidas

    def celda(fila: list[object], clave: str) -> object:
        return fila[c[clave]] if c[clave] < len(fila) else None

    for fila in filas[inicio + 1:]:
        desc = celda(fila, "desc")
        d = " ".join(str(desc).split()) if desc is not None else ""
        d_norm = _norm(d)
        total = _num(celda(fila, "total"))

        if cola:
            if d_norm == "valor neto total":
                pres.neto_declarado = int(total) if total is not None else None
                break
            continue
        if d_norm == "valor neto item":
            if total is not None:
                pres.subtotales[seccion] = int(total)
            continue
        if d_norm.startswith("costo directo"):
            pres.directo_declarado = int(total) if total is not None else None
            cola = True
            continue

        cant, precio = _num(celda(fila, "cant")), _num(celda(fila, "precio"))
        unidad_txt = celda(fila, "unidad")
        codigo = _codigo(celda(fila, "item"))

        if d and cant is None and precio is None and unidad_txt is None and total is None:
            seccion = d  # encabezado de sección ("1. Rack de comunicaciones")
            continue
        if cant is None and precio is None:
            continue  # fila vacía o decorativa
        if cant is None or precio is None:
            raise ErrorPresupuesto(f"Partida incompleta (cantidad o precio faltante): {d or codigo or '(sin descripción)'}")
        if cant == 0:
            if d:
                pres.omitidas.append(d)
            continue
        if not d:
            raise ErrorPresupuesto(f"Partida sin descripción (ítem {codigo or '?'}).")
        if cant < 0 or precio < 0:
            raise ErrorPresupuesto(f"Cantidad o precio negativo en: {d}")
        u = UNIDADES.get(_norm(unidad_txt))
        if u is None:
            raise ErrorPresupuesto(f'Unidad desconocida "{unidad_txt}" en: {d}')
        pres.partidas.append(Partida(seccion, codigo, d, u, categoria_de(seccion), cant, precio, total))

    if not pres.partidas:
        raise ErrorPresupuesto("El presupuesto no tiene partidas.")
    verificar(pres)
    return pres


def verificar(pres: Presupuesto) -> None:
    for p in pres.partidas:
        if p.total_declarado is not None and int(p.total_declarado) != p.valor:
            pres.avisos.append(f'"{p.descripcion}": {p.cantidad} × {p.costo_unitario} = {p.valor}, la planilla dice {int(p.total_declarado)}.')
    por_seccion: dict[str, int] = {}
    for p in pres.partidas:
        por_seccion[p.seccion] = por_seccion.get(p.seccion, 0) + p.valor
    for sec, decl in pres.subtotales.items():
        if por_seccion.get(sec, 0) != decl:
            pres.avisos.append(f'Sección "{sec}": las partidas suman {por_seccion.get(sec, 0)} y el subtotal declarado es {decl}.')
    suma = sum(por_seccion.values())
    if pres.directo_declarado is not None and pres.directo_declarado != suma:
        dif = suma - pres.directo_declarado
        excluidas = [s for s, v in por_seccion.items() if v == dif]
        causa = f' Coincide con el subtotal de "{excluidas[0]}": parece quedar fuera de la fórmula.' if excluidas else ""
        pres.avisos.append(
            f"Costo directo declarado {pres.directo_declarado} ≠ suma de partidas {suma} (diferencia {dif}).{causa}"
        )


def leer_xlsx(ruta: Path, hoja: str | None) -> list[list[object]]:
    import openpyxl

    wb = openpyxl.load_workbook(ruta, data_only=True, read_only=True)
    nombres = wb.sheetnames
    elegida = hoja or next((n for n in nombres if _norm(n).startswith("itemizado")), None)
    if elegida is None or elegida not in nombres:
        raise ErrorPresupuesto(f'Hoja no encontrada. Hojas: {", ".join(nombres)} (usa --hoja).')
    return [list(r) for r in wb[elegida].iter_rows(values_only=True)]


# ───────────────────────── SQL (una transacción) ─────────────────────────
def lit(v: str | None) -> str:
    return "null" if v is None else "'" + v.replace("'", "''") + "'"


def construir_sql(codigo: str, partidas: list[Partida], reemplazar: bool, aplicar: bool) -> str:
    if not CODIGO_PROYECTO.fullmatch(codigo):
        raise ErrorPresupuesto("El código de proyecto debe tener el formato GT-AAAA-NNN.")
    filas = ",\n    ".join(
        f"({lit(p.categoria)}, {lit(p.codigo)}, {lit(p.descripcion)}, {lit(p.unidad)}, {p.cantidad}, {p.costo_unitario}, {lit(p.seccion)})"
        for p in partidas
    )
    esperado = sum(p.valor for p in partidas)
    secciones = list(dict.fromkeys(p.seccion for p in partidas if p.seccion != SIN_SECCION))
    fases = ",\n    ".join(f"({lit(n)}, {i})" for i, n in enumerate(secciones, 1))
    crear_fases = (
        "insert into public.project_phases (project_id, nombre, orden)\n"
        f"  select v_pid, n, o from (values\n    {fases}\n  ) as f(n, o)\n"
        "  on conflict (project_id, lower(btrim(nombre))) do nothing;"
    ) if secciones else ""
    borrar = "delete from public.project_items where project_id = v_pid; delete from public.project_phases where project_id = v_pid;" if reemplazar else (
        "if exists (select 1 from public.project_items where project_id = v_pid) then "
        "raise exception 'El proyecto ya tiene partidas; usa --reemplazar para sustituirlas.'; end if;"
    )
    final = "raise exception 'DRY_RUN:%', v_json;" if not aplicar else ""
    return f"""do $$
declare
  v_pid uuid;
  v_n integer;
  v_f integer;
  v_suma bigint;
  v_json text;
begin
  select id into v_pid from public.projects where codigo = {lit(codigo)} and deleted_at is null;
  if v_pid is null then raise exception 'El proyecto {codigo} no existe.'; end if;
  {borrar}
  {crear_fases}
  insert into public.project_items (project_id, phase_id, categoria, codigo, descripcion, unidad, cantidad, costo_unitario, notas)
  select v_pid, (select ph.id from public.project_phases ph
                  where ph.project_id = v_pid and lower(btrim(ph.nombre)) = lower(btrim(n))),
         c, k, d, u, q, cu, n from (values
    {filas}
  ) as t(c, k, d, u, q, cu, n);
  select count(*), coalesce(sum(valor), 0) into v_n, v_suma from public.project_items where project_id = v_pid;
  select count(*) into v_f from public.project_items where project_id = v_pid and phase_id is not null;
  if v_n <> {len(partidas)} or v_suma <> {esperado} or v_f <> {sum(1 for p in partidas if p.seccion != SIN_SECCION)} then
    raise exception 'Verificación fallida: % partidas por % (esperado {len(partidas)} por {esperado}).', v_n, v_suma;
  end if;
  v_json := json_build_object('partidas', v_n, 'con_etapa', v_f, 'suma_costos', v_suma)::text;
  {final}
end $$;"""


def _cargar_aplicador():
    spec = importlib.util.spec_from_file_location("aplicar_migracion", Path(__file__).with_name("aplicar-migracion.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def ejecutar(sql: str) -> tuple[int, str]:
    token, ref = _cargar_aplicador().configuracion()
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{ref}/database/query",
        data=json.dumps({"query": sql}).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "importar-presupuesto/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


# ───────────────────────── CLI ─────────────────────────
def resumen(pres: Presupuesto) -> None:
    por_seccion: dict[str, list[Partida]] = {}
    for p in pres.partidas:
        por_seccion.setdefault(p.seccion, []).append(p)
    for sec, ps in por_seccion.items():
        print(f"  {sec} [{ps[0].categoria}]: {len(ps)} partidas, {sum(p.valor for p in ps):,}".replace(",", "."))
    suma = sum(p.valor for p in pres.partidas)
    print(f"Total partidas: {len(pres.partidas)} · suma de costos {suma:,}".replace(",", "."))
    if pres.omitidas:
        print(f"Omitidas (cantidad 0): {', '.join(pres.omitidas)}")
    if pres.neto_declarado:
        margen = (pres.neto_declarado - suma) / pres.neto_declarado * 100
        print(f"Neto de venta declarado {pres.neto_declarado:,} → margen real sobre las partidas: {margen:.1f} %".replace(",", "."))
    for a in pres.avisos:
        print(f"AVISO: {a}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("archivo", type=Path)
    ap.add_argument("--hoja")
    ap.add_argument("--proyecto", help="código del proyecto destino, p. ej. GT-2026-045")
    ap.add_argument("--solo-leer", action="store_true", help="muestra lo leído y termina (sin red)")
    ap.add_argument("--aplicar", action="store_true", help="confirma la transacción si la verificación pasa")
    ap.add_argument("--reemplazar", action="store_true", help="borra antes las partidas existentes del proyecto")
    a = ap.parse_args()

    try:
        pres = parsear(leer_xlsx(a.archivo, a.hoja))
        resumen(pres)
        if a.solo_leer:
            return 0
        if not a.proyecto:
            raise ErrorPresupuesto("Falta --proyecto (o usa --solo-leer).")
        sql = construir_sql(a.proyecto, pres.partidas, a.reemplazar, a.aplicar)
    except ErrorPresupuesto as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1

    status, cuerpo = ejecutar(sql)
    m = re.search(r"DRY_RUN:(\{.*?\})", cuerpo)
    if not a.aplicar and m:
        print(f"DRY-RUN correcto (revertido): {m.group(1)}")
        return 0
    if status >= 400:
        msg = re.search(r'"message":"(.*?)"', cuerpo)
        print(f"FALLÓ (HTTP {status}): {(msg.group(1) if msg else cuerpo[:300])}", file=sys.stderr)
        return 1
    print(f"APLICADO: {len(pres.partidas)} partidas en {a.proyecto}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
