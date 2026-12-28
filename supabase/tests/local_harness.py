# /// script
# requires-python = ">=3.10,<3.13"
# dependencies = ["pgserver>=0.1.4", "psycopg[binary]>=3.2"]
# ///
"""Banco de pruebas local de la migración (Postgres embebido, NO toca Supabase).

Uso:  uv run supabase/tests/local_harness.py

Crea stubs mínimos de Supabase (roles anon/authenticated/service_role, auth.users, auth.uid(),
storage.*), aplica la migración y ejecuta:
  1. estado_general.test.sql (tabla de verdad + restricciones + bitácora)
  2. Pruebas de RLS y privilegios por rol
"""
import sys
import tempfile
from pathlib import Path

import pgserver
import psycopg

ROOT = Path(__file__).resolve().parent
MIGRATIONS = sorted((ROOT.parent / "migrations").glob("*.sql"))

STUBS = """
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text,
  raw_app_meta_data jsonb not null default '{}', raw_user_meta_data jsonb not null default '{}');
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon, service_role;
grant execute on function auth.uid() to authenticated, anon, service_role;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated, anon, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
"""

fails: list[str] = []


def check(name: str, cond: bool, extra: str = "") -> None:
    print(("  ok   " if cond else "  FALLA"), name, extra if not cond else "")
    if not cond:
        fails.append(name)


def expect_error(conn, sql: str, name: str, params=None) -> None:
    try:
        with conn.transaction():
            conn.execute(sql, params)
        check(name, False, "(no falló y debía fallar)")
    except psycopg.Error:
        check(name, True)


def as_user(conn, uid: str | None, role: str = "authenticated") -> None:
    conn.execute("reset role")
    conn.execute("select set_config('request.jwt.claim.sub', %s, false)", (uid or "",))
    conn.execute(f"set role {role}")


def main() -> int:
    tmp = tempfile.mkdtemp(prefix="gt-pg-")
    srv = pgserver.get_server(tmp, cleanup_mode="stop")
    conn = psycopg.connect(srv.get_uri(), autocommit=True)

    conn.execute(STUBS)
    for mig in MIGRATIONS:
        print(f"Aplicando {mig.name} …")
        conn.execute(mig.read_text())
    print("  migraciones aplicadas sin errores")

    for n, fname in enumerate(("estado_general.test.sql", "config_items.test.sql", "seguimiento.test.sql", "fases_avance.test.sql", "informe_site.test.sql"), 1):
        print(f"\n[{n}] {fname}")
        try:
            conn.execute((ROOT / fname).read_text())
            check(fname, False, "(esperaba RAISE EXCEPTION TEST_RESULT)")
        except psycopg.Error as e:
            lines = str(e).splitlines()
            print("  ", lines[0])
            for line in lines[1:12]:
                if line.strip().startswith("["):
                    print("  ", line.strip())
            check(fname, "TEST_RESULT: OK" in str(e))

    print("\n[4] Usuarios y RLS")
    conn.execute("""
      insert into auth.users (id, email, raw_app_meta_data) values
        ('00000000-0000-0000-0000-0000000000a1','admin@t.cl','{"role":"admin"}'),
        ('00000000-0000-0000-0000-0000000000b1','ops@t.cl','{"role":"operaciones"}'),
        ('00000000-0000-0000-0000-0000000000c1','lec@t.cl','{"role":"lectura"}'),
        ('00000000-0000-0000-0000-0000000000d1','sinrol@t.cl','{}'),
        ('00000000-0000-0000-0000-0000000000e1','raro@t.cl','{"role":"superadmin"}');
    """)
    roles = dict(conn.execute("select email, role::text from public.profiles").fetchall())
    check("perfil automático con rol de app_metadata", roles.get("admin@t.cl") == "admin" and roles.get("ops@t.cl") == "operaciones")
    check("sin rol => lectura", roles.get("sinrol@t.cl") == "lectura")
    check("rol inválido => lectura", roles.get("raro@t.cl") == "lectura")
    conn.execute("update public.profiles set activo = false where email = 'raro@t.cl'")

    A, B, C, X = ("00000000-0000-0000-0000-0000000000" + s for s in ("a1", "b1", "c1", "e1"))

    # operaciones crea datos base
    as_user(conn, B)
    cid = conn.execute("insert into public.clients (nombre) values ('Bechtel') returning id").fetchone()[0]
    pid = conn.execute("insert into public.projects (anio, client_id, nombre) values (2026, %s, 'P1') returning id", (cid,)).fetchone()[0]
    check("operaciones inserta cliente y proyecto", True)
    check("created_by se completa con auth.uid()", conn.execute("select created_by::text from public.projects where id=%s", (pid,)).fetchone()[0] == B)

    # lectura
    as_user(conn, C)
    check("lectura ve proyectos (vista)", conn.execute("select count(*) from public.v_projects").fetchone()[0] == 1)
    expect_error(conn, "insert into public.clients (nombre) values ('X')", "lectura NO inserta clientes")
    n = conn.execute("with u as (update public.projects set nombre='hack' where id=%s returning 1) select count(*) from u", (pid,)).fetchone()[0]
    check("lectura NO actualiza proyectos (0 filas)", n == 0)
    n = conn.execute("with u as (update public.profiles set role='admin' where id=%s returning 1) select count(*) from u", (C,)).fetchone()[0]
    check("lectura NO se auto-promueve a admin", n == 0)
    expect_error(conn, "insert into public.project_events (project_id,tipo,actor_id) values (%s,'comentario',%s)", "lectura NO comenta", (pid, C))

    # inactivo
    as_user(conn, X)
    check("usuario inactivo no ve nada", conn.execute("select count(*) from public.projects").fetchone()[0] == 0)

    # anon
    as_user(conn, None, "anon")
    expect_error(conn, "select * from public.projects", "anon NO lee proyectos")
    expect_error(conn, "select * from public.v_projects", "anon NO lee la vista")
    expect_error(conn, "select * from public.profiles", "anon NO lee perfiles")

    # operaciones: comentarios y bitácora inmutable
    as_user(conn, B)
    conn.execute("insert into public.project_events (project_id,tipo,actor_id) values (%s,'comentario',%s)", (pid, B))
    check("operaciones comenta con su propio actor", True)
    expect_error(conn, "insert into public.project_events (project_id,tipo,actor_id) values (%s,'comentario',%s)", "NO comenta suplantando a otro", (pid, A))
    expect_error(conn, "insert into public.project_events (project_id,tipo,actor_id) values (%s,'cambio',%s)", "NO falsifica eventos 'cambio'", (pid, B))
    expect_error(conn, "update public.project_events set detalle='{}'", "bitácora sin UPDATE")
    expect_error(conn, "delete from public.project_events", "bitácora sin DELETE")
    n = conn.execute("with d as (delete from public.projects where id=%s returning 1) select count(*) from d", (pid,)).fetchone()[0]
    check("operaciones NO borra definitivo (0 filas)", n == 0)
    expect_error(conn, "select * from private.project_counters", "authenticated NO lee contadores privados")
    expect_error(conn, "select private.assign_project_codigo()", "authenticated NO ejecuta funciones de trigger")

    # admin
    as_user(conn, A)
    conn.execute("update public.profiles set role='administracion', nombre='Ana' where id=%s", (B,))
    check("admin edita rol y nombre de perfiles", True)
    expect_error(conn, "update public.profiles set email='otro@x.cl' where id=%s", "admin NO edita email del perfil", (B,))
    n = conn.execute("with d as (delete from public.projects where id=%s returning 1) select count(*) from d", (pid,)).fetchone()[0]
    check("admin borra definitivo", n == 1)

    # integridad: no se puede borrar un cliente con proyectos
    as_user(conn, B)
    pid2 = conn.execute("insert into public.projects (anio, client_id, nombre) values (2026, %s, 'P2') returning id", (cid,)).fetchone()[0]
    as_user(conn, A)
    expect_error(conn, "delete from public.clients where id=%s", "no se borra un cliente con proyectos (RESTRICT)", (cid,))


    # ── Ítems, configuración y catálogos
    as_user(conn, B)
    iid = conn.execute(
        "insert into public.project_items (project_id, descripcion, cantidad, costo_unitario) values (%s,'Cable',2,100) returning id",
        (pid2,)).fetchone()[0]
    check("operaciones agrega ítems", True)
    check("valor del ítem calculado (2 × 100)", conn.execute("select valor from public.project_items where id=%s", (iid,)).fetchone()[0] == 200)
    n = conn.execute("with u as (update public.app_settings set value='45'::jsonb where key='plazo_oc_dias' returning 1) select count(*) from u").fetchone()[0]
    check("operaciones NO edita configuración (0 filas)", n == 0)
    expect_error(conn, "insert into public.units (code,label) values ('zz','Zeta')", "operaciones NO crea catálogos")
    expect_error(conn, "select private.iva_rate()", "authenticated NO ejecuta private.iva_rate()")

    as_user(conn, C)
    check("lectura ve costos del proyecto", conn.execute("select count(*) from public.v_project_costs where project_id=%s", (pid2,)).fetchone()[0] == 1)
    expect_error(conn, "insert into public.project_items (project_id, descripcion, cantidad, costo_unitario) values (%s,'x',1,1)", "lectura NO agrega ítems", (pid2,))
    n = conn.execute("with d as (delete from public.project_items where id=%s returning 1) select count(*) from d", (iid,)).fetchone()[0]
    check("lectura NO borra ítems (0 filas)", n == 0)
    check("lectura lee configuración", conn.execute("select count(*) from public.app_settings").fetchone()[0] >= 4)

    as_user(conn, None, "anon")
    expect_error(conn, "select * from public.v_project_costs", "anon NO lee costos")
    expect_error(conn, "select * from public.app_settings", "anon NO lee configuración")
    expect_error(conn, "select * from public.project_items", "anon NO lee ítems")

    as_user(conn, A)
    n = conn.execute("with u as (update public.app_settings set value='45'::jsonb where key='plazo_oc_dias' returning 1) select count(*) from u").fetchone()[0]
    check("admin edita configuración", n == 1)
    expect_error(conn, "update public.app_settings set value='0'::jsonb where key='plazo_oc_dias'", "admin NO guarda un valor inválido")
    expect_error(conn, "insert into public.app_settings (key,value) values ('nueva','1'::jsonb)", "admin NO crea claves de configuración")
    conn.execute("insert into public.units (code,label) values ('zz','Zeta')")
    check("admin crea unidades en el catálogo", True)
    expect_error(conn, "delete from public.units where code='un'", "no se borra una unidad en uso (RESTRICT)")
    n = conn.execute("with d as (delete from public.project_items where id=%s returning 1) select count(*) from d", (iid,)).fetchone()[0]
    check("admin borra ítems", n == 1)


    # ── Seguimientos (hitos): permisos
    as_user(conn, B)
    uid1 = conn.execute(
        "insert into public.project_updates (project_id, resumen, estado_despues, proximo_paso) values (%s,'Avance del día','en_ejecucion','Mañana: tendido') returning id",
        (pid2,)).fetchone()[0]
    check("operaciones registra seguimiento", True)
    check("el autor queda como el usuario", conn.execute("select created_by::text from public.project_updates where id=%s", (uid1,)).fetchone()[0] == B)
    check("el seguimiento actualiza el estado vigente del proyecto",
          conn.execute("select estado_ejecucion::text, proximo_paso from public.projects where id=%s", (pid2,)).fetchone() == ("en_ejecucion", "Mañana: tendido"))
    expect_error(conn, "insert into public.project_updates (project_id, resumen, created_by) values (%s,'Suplanto',%s)", "NO registra a nombre de otro", (pid2, A))
    expect_error(conn, "insert into public.project_updates (project_id, resumen, fecha_original) values (%s,'x',now())", "NO fija fecha_original al insertar", (pid2,))
    conn.execute("update public.project_updates set resumen='Avance corregido' where id=%s", (uid1,))
    check("el autor edita su resumen", conn.execute("select resumen from public.project_updates where id=%s", (uid1,)).fetchone()[0] == "Avance corregido")
    expect_error(conn, "update public.project_updates set estado_despues='ejecutado' where id=%s", "NO edita el estado resultante a posteriori", (uid1,))

    as_user(conn, C)
    check("lectura ve el historial de seguimientos", conn.execute("select count(*) from public.project_updates where project_id=%s", (pid2,)).fetchone()[0] == 1)
    expect_error(conn, "insert into public.project_updates (project_id, resumen) values (%s,'x')", "lectura NO registra seguimientos", (pid2,))
    n = conn.execute("with u as (update public.project_updates set resumen='hack' where id=%s returning 1) select count(*) from u", (uid1,)).fetchone()[0]
    check("lectura NO edita seguimientos (0 filas)", n == 0)
    check("lectura consulta la ficha del cliente", conn.execute("select count(*) from public.v_client_overview where client_id=%s", (cid,)).fetchone()[0] == 1)

    as_user(conn, None, "anon")
    expect_error(conn, "select * from public.project_updates", "anon NO lee seguimientos")
    expect_error(conn, "select * from public.v_client_overview", "anon NO lee la ficha de cliente")

    # otro usuario con escritura no edita lo ajeno; el admin sí
    conn.execute("reset role")
    conn.execute("insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-0000-0000-0000000000f1','ops2@t.cl','{\"role\":\"operaciones\"}')")
    as_user(conn, "00000000-0000-0000-0000-0000000000f1")
    n = conn.execute("with u as (update public.project_updates set resumen='ajeno' where id=%s returning 1) select count(*) from u", (uid1,)).fetchone()[0]
    check("otro usuario NO edita el seguimiento ajeno (0 filas)", n == 0)
    n = conn.execute("with d as (delete from public.project_updates where id=%s returning 1) select count(*) from d", (uid1,)).fetchone()[0]
    check("otro usuario NO borra el seguimiento ajeno (0 filas)", n == 0)
    as_user(conn, A)
    n = conn.execute("with u as (update public.project_updates set resumen='moderado' where id=%s returning 1) select count(*) from u", (uid1,)).fetchone()[0]
    check("admin edita seguimientos ajenos", n == 1)
    as_user(conn, B)
    n = conn.execute("with d as (delete from public.project_updates where id=%s returning 1) select count(*) from d", (uid1,)).fetchone()[0]
    check("el autor borra su seguimiento", n == 1)

    # service_role (importación): los triggers funcionan sin permisos sobre el esquema private
    as_user(conn, None, "service_role")
    row = conn.execute(
        "insert into public.projects (client_id, nombre, valor_neto) values (%s,'Import',1000) returning codigo, iva, valor_total, plazo_oc_dias",
        (cid,)).fetchone()
    check("service_role inserta proyecto (código, IVA y plazo automáticos)", row[0].startswith("GT-") and row[1] == 190 and row[2] == 1190 and row[3] == 45, str(row))

    # endurecimiento (20261028120000_hardening.sql)
    conn.execute("reset role")
    conn.execute("create table public.zz_futura (id int)")
    check("tabla futura sin permisos para anon", not conn.execute("select has_table_privilege('anon','public.zz_futura','select')").fetchone()[0])
    conn.execute("drop table public.zz_futura")

    as_user(conn, A)
    expect_error(conn, "update public.profiles set role = 'lectura' where id = %s", "no se puede degradar al último admin", (A,))
    expect_error(conn, "update public.profiles set activo = false where id = %s", "no se puede desactivar al último admin", (A,))
    as_user(conn, None, "service_role")
    conn.execute("update public.profiles set role = 'admin' where id = %s", (B,))
    as_user(conn, A)
    conn.execute("update public.profiles set role = 'lectura' where id = %s", (A,))
    check("con otro admin activo, un admin puede degradarse", True)
    as_user(conn, B)
    expect_error(conn, "update public.profiles set activo = false where id = %s", "el admin restante tampoco puede desactivarse", (B,))
    conn.execute("update public.profiles set nombre = 'x' where id = %s", (B,))
    check("editar otros campos no dispara la regla", True)

    # rutas de storage (20261028130000_storage_paths.sql)
    as_user(conn, None, "service_role")
    spid = conn.execute("insert into public.projects (client_id, nombre) values (%s,'Docs') returning id", (cid,)).fetchone()[0]
    as_user(conn, B)
    ins = "insert into storage.objects (bucket_id, name) values ('project-documents', %s)"
    conn.execute(ins, (f"{spid}/oc-001.pdf",))
    check("sube a la carpeta de un proyecto existente", True)
    expect_error(conn, ins, "NO sube a la raíz del bucket", ("oc-001.pdf",))
    expect_error(conn, ins, "NO sube a otro proyecto inexistente", ("11111111-1111-1111-1111-111111111111/a.pdf",))
    expect_error(conn, ins, "NO sube con subcarpetas", (f"{spid}/sub/a.pdf",))
    expect_error(conn, ins, "NO sube con ruta tipo ../", (f"{spid}/../x/a.pdf",))
    expect_error(conn, ins, "NO sube con uuid en mayúsculas", (f"{str(spid).upper()}/a.pdf",))
    as_user(conn, C)
    expect_error(conn, ins, "lectura NO sube aunque la ruta sea válida", (f"{spid}/b.pdf",))
    as_user(conn, B)
    doc = "insert into public.documents (project_id, tipo, nombre, storage_path, mime_type, size_bytes) values (%s, %s, 'OC', %s, 'application/pdf', 10)"
    tipo = conn.execute("select code from public.document_types limit 1").fetchone()[0]
    conn.execute(doc, (spid, tipo, f"{spid}/oc-001.pdf"))
    check("documents acepta ruta dentro de su proyecto", True)
    expect_error(conn, doc, "documents NO acepta ruta de otro proyecto", (spid, tipo, "11111111-1111-1111-1111-111111111111/a.pdf"))

    # importador de presupuesto: una etapa por sección (20261030120000_fases_avance.sql)
    print("\n[5] Importador de presupuesto → etapas")
    import importlib.util
    from decimal import Decimal
    spec = importlib.util.spec_from_file_location("imp", ROOT.parent.parent / "scripts" / "importar-presupuesto.py")
    imp = importlib.util.module_from_spec(spec)
    sys.modules["imp"] = imp
    spec.loader.exec_module(imp)
    as_user(conn, None, "service_role")
    ipid, icod = conn.execute("insert into public.projects (client_id, nombre) values (%s,'Import fases') returning id, codigo", (cid,)).fetchone()
    P = imp.Partida
    partidas = [
        P("1. Rack", "A1", "Rack 42U", "un", "material", Decimal("1"), Decimal("1000"), None),
        P("1. Rack", "A2", "Patch panel", "un", "material", Decimal("2"), Decimal("50"), None),
        P("2. Canalizaciones", None, "Ducto", "m", "material", Decimal("10"), Decimal("20"), None),
        P(imp.SIN_SECCION, None, "Suelto", "un", "material", Decimal("1"), Decimal("5"), None),
    ]
    expect_error(conn, imp.construir_sql(icod, partidas, False, False), "dry-run revierte (DRY_RUN)")
    check("dry-run no deja etapas", conn.execute("select count(*) from public.project_phases where project_id=%s", (ipid,)).fetchone()[0] == 0)
    conn.execute(imp.construir_sql(icod, partidas, False, True))
    fases = conn.execute("select nombre, orden from public.project_phases where project_id=%s order by orden", (ipid,)).fetchall()
    check("crea una etapa por sección, en orden", fases == [("1. Rack", 1), ("2. Canalizaciones", 2)], str(fases))
    por = dict(conn.execute("select coalesce(ph.nombre,'-'), count(*) from public.project_items i left join public.project_phases ph on ph.id=i.phase_id where i.project_id=%s group by 1", (ipid,)).fetchall())
    check("ítems asignados a su etapa; sin sección queda sin etapa", por == {"1. Rack": 2, "2. Canalizaciones": 1, "-": 1}, str(por))
    expect_error(conn, imp.construir_sql(icod, partidas, False, True), "reimportar sin --reemplazar falla")
    conn.execute(imp.construir_sql(icod, partidas[:3], True, True))
    check("--reemplazar rehace etapas e ítems", conn.execute("select count(*) from public.project_phases where project_id=%s", (ipid,)).fetchone()[0] == 2
          and conn.execute("select count(*) from public.project_items where project_id=%s", (ipid,)).fetchone()[0] == 3)


    print("\n[6] Módulo Leads")
    conn.execute("reset role")
    conn.execute("""
      insert into auth.users (id, email, raw_app_meta_data) values
        ('00000000-0000-0000-0000-0000000000e5','leads-ops@t.cl','{"role":"operaciones"}'),
        ('00000000-0000-0000-0000-0000000000e6','leads-lec@t.cl','{"role":"lectura"}'),
        ('00000000-0000-0000-0000-0000000000e7','leads-adm@t.cl','{"role":"admin"}');
    """)
    B = "00000000-0000-0000-0000-0000000000e5"   # operaciones (solo para esta sección)
    C = "00000000-0000-0000-0000-0000000000e6"   # lectura
    A = "00000000-0000-0000-0000-0000000000e7"   # admin
    as_user(conn, B)
    lid = conn.execute("insert into public.leads (nombre, empresa, email, rut, canal, servicio) values ('Ana Pérez','ACME SpA','ana@acme.cl','76.111.222-3','web','cctv') returning id").fetchone()[0]
    check("operaciones crea lead", True)
    check("evento 'creado' automático", conn.execute("select count(*) from public.lead_events where lead_id=%s and tipo='creado'", (lid,)).fetchone()[0] == 1)
    expect_error(conn, "insert into public.leads (nombre, etapa) values ('X','inventada')", "etapa fuera del catálogo falla")
    expect_error(conn, "insert into public.leads (nombre, score) values ('X', 150)", "score fuera de rango falla")
    expect_error(conn, "insert into public.leads (nombre, servicio) values ('X','no_existe')", "servicio inexistente falla")
    conn.execute("update public.leads set etapa='contactado' where id=%s", (lid,))
    check("cambio de etapa deja evento", conn.execute("select count(*) from public.lead_events where lead_id=%s and tipo='etapa'", (lid,)).fetchone()[0] == 1)
    conn.execute("insert into public.lead_events (lead_id, tipo, detalle, actor_id) values (%s,'nota','{\"texto\":\"hola\"}',%s)", (lid, B))
    check("operaciones agrega nota propia", True)
    expect_error(conn, "insert into public.lead_events (lead_id, tipo, detalle, actor_id) values (%s,'etapa','{}',%s)", "NO falsifica eventos que no son notas", (lid, B))
    expect_error(conn, "insert into public.lead_events (lead_id, tipo, detalle, actor_id) values (%s,'nota','{}',%s)", "NO escribe notas a nombre de otro", (lid, A))
    expect_error(conn, "update public.lead_events set detalle='{}' where lead_id=%s", "bitácora de leads inmutable (update)", (lid,))
    expect_error(conn, "delete from public.lead_events where lead_id=%s", "bitácora de leads inmutable (delete)", (lid,))
    conn.execute("insert into public.lead_messages (lead_id, direccion, canal, contenido, autor_id) values (%s,'saliente','email','Cotización enviada',%s)", (lid, B))
    check("registra mensaje saliente propio", True)
    expect_error(conn, "insert into public.lead_messages (lead_id, direccion, contenido, autor_id) values (%s,'entrante','x',%s)", "usuario NO inserta mensajes entrantes", (lid, B))
    expect_error(conn, "insert into public.lead_messages (lead_id, direccion, contenido, autor_id) values (%s,'saliente','x',%s)", "NO registra mensajes a nombre de otro", (lid, A))
    expect_error(conn, "insert into public.lead_llm_usage (proveedor, modelo) values ('groq','x')", "usuario NO escribe consumo de IA")

    as_user(conn, C)
    check("lectura ve leads", conn.execute("select count(*) from public.leads").fetchone()[0] == 1)
    expect_error(conn, "insert into public.leads (nombre) values ('X')", "lectura NO crea leads")
    n = conn.execute("with u as (update public.leads set nombre='hack' where id=%s returning 1) select count(*) from u", (lid,)).fetchone()[0]
    check("lectura NO edita leads (0 filas)", n == 0)
    expect_error(conn, "select public.convertir_lead_a_cliente(%s)", "lectura NO convierte leads", (lid,))
    as_user(conn, None, "anon")
    expect_error(conn, "select * from public.leads", "anon NO lee leads")
    expect_error(conn, "select public.convertir_lead_a_cliente(gen_random_uuid())", "anon NO ejecuta la conversión")

    as_user(conn, B)
    cli = conn.execute("select public.convertir_lead_a_cliente(%s)", (lid,)).fetchone()[0]
    nombre, rut = conn.execute("select nombre, rut from public.clients where id=%s", (cli,)).fetchone()
    check("conversión crea cliente con la empresa y el RUT", nombre == "ACME SpA" and rut == "76.111.222-3", f"{nombre}/{rut}")
    lead = conn.execute("select client_id, etapa, convertido_at is not null from public.leads where id=%s", (lid,)).fetchone()
    check("lead queda enlazado, ganado y con fecha", lead == (cli, "ganado", True), str(lead))
    check("conversión deja evento", conn.execute("select count(*) from public.lead_events where lead_id=%s and tipo='convertido'", (lid,)).fetchone()[0] == 1)
    check("conversión idempotente", conn.execute("select public.convertir_lead_a_cliente(%s)", (lid,)).fetchone()[0] == cli)

    # segundo lead con el mismo RUT → se enlaza al mismo cliente y completa solo campos vacíos
    lid2 = conn.execute("insert into public.leads (nombre, empresa, telefono, rut) values ('Luis Soto','Otra razón','+56911112222','76.111.222-3') returning id").fetchone()[0]
    check("mismo RUT enlaza al cliente existente", conn.execute("select public.convertir_lead_a_cliente(%s)", (lid2,)).fetchone()[0] == cli)
    check("no duplica clientes", conn.execute("select count(*) from public.clients where rut='76.111.222-3'").fetchone()[0] == 1)
    tel, nom = conn.execute("select contacto_telefono, nombre from public.clients where id=%s", (cli,)).fetchone()
    check("completa vacíos y no pisa el nombre", tel == "+56911112222" and nom == "ACME SpA", f"{tel}/{nom}")
    # sin RUT: enlaza por nombre exacto, sin distinguir mayúsculas
    lid3 = conn.execute("insert into public.leads (nombre) values ('acme spa') returning id").fetchone()[0]
    check("sin RUT enlaza por nombre exacto", conn.execute("select public.convertir_lead_a_cliente(%s)", (lid3,)).fetchone()[0] == cli)

    # servidor (service role): ingesta idempotente y mensaje entrante
    as_user(conn, None, "service_role")
    ref = conn.execute("insert into public.leads (nombre, canal, referencia_externa) values ('Web','whatsapp','chatwoot:1') returning id").fetchone()[0]
    expect_error(conn, "insert into public.leads (nombre, referencia_externa) values ('Dup','chatwoot:1')", "referencia externa duplicada falla")
    conn.execute("insert into public.lead_messages (lead_id, direccion, contenido, referencia_externa) values (%s,'entrante','Hola','m1')", (ref,))
    expect_error(conn, "insert into public.lead_messages (lead_id, direccion, contenido, referencia_externa) values (%s,'entrante','Hola','m1')", "mensaje externo duplicado falla", (ref,))
    check("mensaje entrante actualiza último contacto", conn.execute("select ultimo_contacto_at is not null from public.leads where id=%s", (ref,)).fetchone()[0])
    conn.execute("insert into public.lead_llm_usage (lead_id, proveedor, modelo) values (%s,'groq','llama')", (ref,))
    aid = conn.execute("insert into public.lead_alerts (lead_id, tipo, mensaje) values (%s,'humano','Revisar') returning id", (ref,)).fetchone()[0]
    check("servidor escribe consumo de IA y alertas", True)

    as_user(conn, C)
    n = conn.execute("with u as (update public.lead_alerts set leida=true where id=%s returning 1) select count(*) from u", (aid,)).fetchone()[0]
    check("lectura NO marca alertas (0 filas)", n == 0)
    as_user(conn, B)
    n = conn.execute("with u as (update public.lead_alerts set leida=true where id=%s returning 1) select count(*) from u", (aid,)).fetchone()[0]
    check("operaciones marca alerta leída", n == 1)
    expect_error(conn, "update public.lead_alerts set mensaje='x' where id=%s", "alertas: solo se edita 'leida'", (aid,))
    n = conn.execute("with d as (delete from public.leads where id=%s returning 1) select count(*) from d", (ref,)).fetchone()[0]
    check("operaciones NO borra leads definitivamente", n == 0, f"n={n}")
    as_user(conn, A)
    n = conn.execute("with d as (delete from public.leads where id=%s returning 1) select count(*) from d", (ref,)).fetchone()[0]
    hijos = conn.execute("select count(*) from public.lead_messages where lead_id=%s", (ref,)).fetchone()[0]
    check("admin borra definitivo y cascada limpia hijos", n == 1 and hijos == 0, f"n={n} hijos={hijos}")

    conn.execute("reset role")
    print()
    if fails:
        print(f"RESULTADO: {len(fails)} fallo(s):", *fails, sep="\n  - ")
        return 1
    print("RESULTADO: todas las pruebas pasan")
    return 0


if __name__ == "__main__":
    sys.exit(main())
