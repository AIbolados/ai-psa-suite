-- AI PSA Suite — esquema inicial consolidado
-- Una sola migración, sin parches. Aplicar una vez sobre el proyecto vacío (São Paulo).
-- Principio: nada de negocio queda fijo en código. Plazos, prefijos, listados y etiquetas
-- viven en tablas editables por admin (sección 5). Solo la lógica estructural (estados que
-- gobiernan el flujo, roles) es enum, y el IVA de Chile (19 %) es una constante legal única.
--
-- Orden: esquema privado → tipos → perfiles/autorización → triggers genéricos → configuración
--        → clientes → OC/facturas → proyectos → ítems → documentos → bitácora → vistas → RLS → storage.

-- ═══════════════════════════════════════════════════════════════
-- 0. Esquema privado (no expuesto por la API REST)
-- ═══════════════════════════════════════════════════════════════
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- ═══════════════════════════════════════════════════════════════
-- 1. Tipos estructurales (gobiernan la lógica; los listados descriptivos son catálogos)
-- ═══════════════════════════════════════════════════════════════
create type public.app_role         as enum ('admin', 'operaciones', 'administracion', 'lectura');
create type public.estado_doc       as enum ('ok', 'pendiente', 'na');
create type public.estado_ejecucion as enum ('pendiente', 'en_ejecucion', 'ejecutado', 'suspendido', 'na');
create type public.estado_pago      as enum ('pendiente', 'pagado');
create type public.origen_documento as enum ('subido', 'generado');

-- ═══════════════════════════════════════════════════════════════
-- 2. Perfiles (1:1 con auth.users)
-- ═══════════════════════════════════════════════════════════════
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  nombre     text,
  role       public.app_role not null default 'lectura',
  activo     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ═══════════════════════════════════════════════════════════════
-- 3. Autorización (schema private). SECURITY DEFINER: leen profiles sin recursión de RLS.
-- ═══════════════════════════════════════════════════════════════
create function private.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and activo);
$$;

create function private.can_write() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and activo and role in ('admin', 'operaciones', 'administracion')
  );
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles where id = (select auth.uid()) and activo and role = 'admin'
  );
$$;

revoke all on function private.is_active_user(), private.can_write(), private.is_admin() from public, anon;
grant execute on function private.is_active_user(), private.can_write(), private.is_admin() to authenticated;

-- Perfil automático al crear un usuario. El rol sale de app_metadata (no editable por el usuario).
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := 'lectura';
begin
  if new.raw_app_meta_data ->> 'role' in ('admin', 'operaciones', 'administracion', 'lectura') then
    v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
  end if;

  insert into public.profiles (id, email, nombre, role)
  values (new.id, new.email, new.raw_user_meta_data ->> 'nombre', v_role);
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ═══════════════════════════════════════════════════════════════
-- 4. Triggers de auditoría genéricos
-- ═══════════════════════════════════════════════════════════════
create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function private.touch_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;
  return new;
end;
$$;

create trigger trg_profiles_updated before update on public.profiles
  for each row execute function private.set_updated_at();

-- ═══════════════════════════════════════════════════════════════
-- 5. Configuración y catálogos (editables por admin desde la app)
-- ═══════════════════════════════════════════════════════════════

-- 5.1 Parámetros del sistema. Solo se pueden editar valores de claves conocidas y validadas.
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  descripcion text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);

create function private.validate_setting() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_txt text;
begin
  if tg_op = 'UPDATE' and new.key is distinct from old.key then
    raise exception 'La clave de configuración no se puede cambiar';
  end if;
  v_txt := new.value #>> '{}';

  if new.key = 'plazo_oc_dias' then
    if jsonb_typeof(new.value) <> 'number' then raise exception 'plazo_oc_dias debe ser un número'; end if;
    if v_txt::numeric <> trunc(v_txt::numeric) or v_txt::numeric < 1 or v_txt::numeric > 365 then
      raise exception 'plazo_oc_dias debe ser un entero entre 1 y 365';
    end if;
  elsif new.key = 'timezone' then
    if jsonb_typeof(new.value) <> 'string'
       or not exists (select 1 from pg_catalog.pg_timezone_names where name = v_txt) then
      raise exception 'timezone no es una zona horaria válida';
    end if;
  elsif new.key = 'codigo_prefijo' then
    if jsonb_typeof(new.value) <> 'string' or v_txt !~ '^[A-Z]{2,5}$' then
      raise exception 'codigo_prefijo debe tener de 2 a 5 letras mayúsculas';
    end if;
  elsif new.key = 'moneda' then
    if jsonb_typeof(new.value) <> 'string' or v_txt !~ '^[A-Z]{3}$' then
      raise exception 'moneda debe ser un código de 3 letras (ej. CLP)';
    end if;
  else
    raise exception 'Configuración desconocida: %', new.key;
  end if;

  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger trg_app_settings_validate before insert or update on public.app_settings
  for each row execute function private.validate_setting();

insert into public.app_settings (key, value, descripcion) values
  ('plazo_oc_dias', '60'::jsonb,                'Días desde la cotización tras los cuales una OC pendiente pasa a "rechazo"'),
  ('timezone',      '"America/Santiago"'::jsonb, 'Zona horaria para fechas y plazos'),
  ('codigo_prefijo','"GT"'::jsonb,              'Prefijo del código de proyecto (PREFIJO-AAAA-NNN)'),
  ('moneda',        '"CLP"'::jsonb,             'Moneda de los montos');

create function private.setting_text(p_key text) returns text
language sql stable security definer set search_path = '' as $$
  select value #>> '{}' from public.app_settings where key = p_key;
$$;

create function private.setting_numeric(p_key text) returns numeric
language sql stable security definer set search_path = '' as $$
  select (value #>> '{}')::numeric from public.app_settings where key = p_key;
$$;

revoke all on function private.setting_text(text), private.setting_numeric(text) from public, anon;
grant execute on function private.setting_text(text), private.setting_numeric(text) to authenticated;

-- 5.2 Etiquetas y tonos de estados (la lógica usa el código; la etiqueta es editable)
create table public.status_catalog (
  grupo    text not null,
  codigo   text not null,
  etiqueta text not null check (length(btrim(etiqueta)) > 0),
  tono     text not null default 'neutral' check (tono in ('ok', 'info', 'warn', 'bad', 'neutral')),
  orden    integer not null default 0,
  primary key (grupo, codigo)
);

insert into public.status_catalog (grupo, codigo, etiqueta, tono, orden) values
  ('estado_general', 'ejecucion_pendiente',      'Ejecución pendiente',     'neutral', 1),
  ('estado_general', 'en_ejecucion',             'En ejecución',            'info',    2),
  ('estado_general', 'completar_documentacion',  'Completar documentación', 'warn',    3),
  ('estado_general', 'falta_probe',              'Falta Probe',             'warn',    4),
  ('estado_general', 'listo_para_facturar',      'Listo para facturar',     'info',    5),
  ('estado_general', 'facturado_por_cobrar',     'Facturado - por cobrar',  'warn',    6),
  ('estado_general', 'pagado',                   'Pagado',                  'ok',      7),
  ('estado_general', 'rechazado',                'Rechazado',               'bad',     8),
  ('estado_general', 'suspendido',               'Suspendido',              'neutral', 9),
  ('estado_ejecucion', 'pendiente',    'Pendiente',    'neutral', 1),
  ('estado_ejecucion', 'en_ejecucion', 'En ejecución', 'info',    2),
  ('estado_ejecucion', 'ejecutado',    'Ejecutado',    'ok',      3),
  ('estado_ejecucion', 'suspendido',   'Suspendido',   'neutral', 4),
  ('estado_ejecucion', 'na',           'N/A',          'neutral', 5),
  ('estado_doc', 'ok',        'OK',        'ok',      1),
  ('estado_doc', 'pendiente', 'Pendiente', 'warn',    2),
  ('estado_doc', 'na',        'N/A',       'neutral', 3),
  ('estado_doc', 'rechazo',   'Rechazo',   'bad',     4),
  ('estado_pago', 'pendiente', 'Pendiente', 'warn', 1),
  ('estado_pago', 'pagado',    'Pagado',    'ok',   2),
  ('estado_facturacion', 'pendiente',  'Pendiente',  'warn', 1),
  ('estado_facturacion', 'facturado',  'Facturado',  'ok',   2);

-- 5.3 Catálogos descriptivos (el admin agrega o desactiva valores sin migraciones)
create table public.service_types (
  code   text primary key check (code ~ '^[a-z0-9_]+$'),
  label  text not null check (length(btrim(label)) > 0),
  orden  integer not null default 0,
  activo boolean not null default true
);
insert into public.service_types (code, label, orden) values
  ('cableado_estructurado', 'Cableado estructurado',            1),
  ('respaldo_energetico',   'Respaldo energético (UPS y baterías)', 2),
  ('cctv',                  'CCTV / videovigilancia',           3),
  ('control_acceso',        'Control de acceso',                4),
  ('proyecto_integral',     'Proyecto integral',                5),
  ('mantenimiento_soporte', 'Mantenimiento y soporte',          6),
  ('otro',                  'Otro',                             99);

create table public.document_types (
  code   text primary key check (code ~ '^[a-z0-9_]+$'),
  label  text not null check (length(btrim(label)) > 0),
  orden  integer not null default 0,
  activo boolean not null default true
);
insert into public.document_types (code, label, orden) values
  ('cotizacion',      'Cotización',        1),
  ('presupuesto',     'Presupuesto',       2),
  ('oc',              'Orden de compra',   3),
  ('probe',           'Probe',             4),
  ('informe_tecnico', 'Informe técnico',   5),
  ('informe_avance',  'Informe de avance', 6),
  ('factura',         'Factura',           7),
  ('otro',            'Otro',              99);

create table public.item_categories (
  code   text primary key check (code ~ '^[a-z0-9_]+$'),
  label  text not null check (length(btrim(label)) > 0),
  orden  integer not null default 0,
  activo boolean not null default true
);
-- Hoy se usan insumos y materiales; el resto queda disponible para activar cuando se necesite.
insert into public.item_categories (code, label, orden, activo) values
  ('material',   'Material',            1, true),
  ('insumo',     'Insumo',              2, true),
  ('mano_obra',  'Mano de obra',        3, false),
  ('equipo',     'Equipo',              4, false),
  ('transporte', 'Transporte y viáticos', 5, false);

create table public.units (
  code   text primary key check (code ~ '^[a-z0-9_]+$'),
  label  text not null check (length(btrim(label)) > 0),
  orden  integer not null default 0,
  activo boolean not null default true
);
insert into public.units (code, label, orden) values
  ('un',    'Unidad',      1),
  ('m',     'Metro',       2),
  ('kg',    'Kilogramo',   3),
  ('gl',    'Global',      4),
  ('hh',    'Hora-hombre', 5),
  ('caja',  'Caja',        6),
  ('rollo', 'Rollo',       7);

create table public.priorities (
  code   text primary key check (code ~ '^[a-z0-9_]+$'),
  label  text not null check (length(btrim(label)) > 0),
  orden  integer not null default 0,
  activo boolean not null default true
);
insert into public.priorities (code, label, orden) values
  ('urgente', 'Urgente', 1),
  ('alta',    'Alta',    2),
  ('media',   'Media',   3),
  ('baja',    'Baja',    4);

-- ═══════════════════════════════════════════════════════════════
-- 6. Clientes
-- ═══════════════════════════════════════════════════════════════
create table public.clients (
  id                uuid primary key default gen_random_uuid(),
  nombre            text not null check (length(btrim(nombre)) > 0),
  rut               text,
  contacto_nombre   text,
  contacto_email    text,
  contacto_telefono text,
  notas             text,
  activo            boolean not null default true,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references public.profiles (id) on delete set null,
  updated_by        uuid references public.profiles (id) on delete set null
);
create unique index clients_nombre_uq on public.clients (lower(btrim(nombre))) where deleted_at is null;

-- ═══════════════════════════════════════════════════════════════
-- 7. Órdenes de compra y facturas
--    Una OC o una factura puede cubrir varios proyectos (la planilla lo hace).
-- ═══════════════════════════════════════════════════════════════
create table public.purchase_orders (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients (id) on delete restrict,
  numero     text not null check (length(btrim(numero)) > 0),
  fecha      date,
  notas      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  constraint purchase_orders_cliente_numero_uq unique (client_id, numero),
  constraint purchase_orders_id_cliente_uq unique (id, client_id)
);

-- numero puede ser null: la planilla tiene un proyecto facturado sin número registrado.
create table public.invoices (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete restrict,
  numero      text check (numero is null or length(btrim(numero)) > 0),
  fecha       date,
  estado_pago public.estado_pago not null default 'pendiente',
  fecha_pago  date,
  notas       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null,
  updated_by  uuid references public.profiles (id) on delete set null,
  constraint invoices_cliente_numero_uq unique (client_id, numero),
  constraint invoices_id_cliente_uq unique (id, client_id),
  constraint invoices_fecha_pago_coherente check (estado_pago = 'pagado' or fecha_pago is null)
);

-- ═══════════════════════════════════════════════════════════════
-- 8. Proyectos (unidad central de seguimiento)
-- ═══════════════════════════════════════════════════════════════
create table public.projects (
  id                 uuid primary key default gen_random_uuid(),
  codigo             text not null,
  anio               integer not null,
  client_id          uuid not null references public.clients (id) on delete restrict,
  nombre             text not null check (length(btrim(nombre)) > 0),
  descripcion        text,
  tipo_servicio      text not null default 'otro' references public.service_types (code) on update cascade,
  responsable_id     uuid references public.profiles (id) on delete set null,
  prioridad          text not null default 'media' references public.priorities (code) on update cascade,

  cotizacion_nro     text,
  cotizacion_fecha   date,
  plazo_oc_dias      integer not null,      -- se completa desde app_settings si no se informa
  purchase_order_id  uuid,
  probe_nro          text,

  -- Montos: iva y valor_total se calculan por trigger desde valor_neto (ver private.iva_rate()).
  valor_neto         bigint,
  iva                bigint,
  valor_total        bigint,
  monto_manual       boolean not null default false,

  -- Selección manual que pisa el estado derivado (p. ej. "N/A" cuando no aplica OC)
  override_cotizacion public.estado_doc,
  override_oc         public.estado_doc,
  override_probe      public.estado_doc,

  estado_ejecucion   public.estado_ejecucion not null default 'pendiente',
  invoice_id         uuid,
  observaciones      text,

  -- Seguimiento vigente: lo actualiza el trigger al registrar un seguimiento (project_updates)
  esperando_a        text,         -- de quién o de qué depende el siguiente paso
  esperando_motivo   text,         -- qué falta específicamente
  proximo_paso       text,         -- acción concreta inmediata
  proximo_paso_fecha date,         -- para cuándo
  last_activity_at   timestamptz,  -- fecha del último seguimiento aplicado

  deleted_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles (id) on delete set null,
  updated_by         uuid references public.profiles (id) on delete set null,

  constraint projects_codigo_uq unique (codigo),
  constraint projects_codigo_formato check (codigo ~ '^[A-Z]{2,5}-[0-9]{4}-[0-9]{3,}$'),
  constraint projects_anio_rango check (anio between 2020 and 2100),
  constraint projects_codigo_anio check (substring(codigo from '^[A-Z]{2,5}-([0-9]{4})-')::integer = anio),
  constraint projects_plazo_positivo check (plazo_oc_dias > 0),
  constraint projects_montos_no_negativos check (
    coalesce(valor_neto, 0) >= 0 and coalesce(iva, 0) >= 0 and coalesce(valor_total, 0) >= 0
  ),
  constraint projects_total_coherente check (
    valor_total is null or valor_neto is null or iva is null or valor_total = valor_neto + iva
  ),
  -- La OC y la factura deben ser del mismo cliente que el proyecto
  constraint projects_oc_fk foreign key (purchase_order_id, client_id)
    references public.purchase_orders (id, client_id) on delete set null (purchase_order_id),
  constraint projects_invoice_fk foreign key (invoice_id, client_id)
    references public.invoices (id, client_id) on delete set null (invoice_id)
);

create index projects_client_idx      on public.projects (client_id)         where deleted_at is null;
create index projects_anio_idx        on public.projects (anio)              where deleted_at is null;
create index projects_oc_idx          on public.projects (purchase_order_id) where purchase_order_id is not null;
create index projects_invoice_idx     on public.projects (invoice_id)        where invoice_id is not null;
create index projects_responsable_idx on public.projects (responsable_id)    where responsable_id is not null;

-- Contador del correlativo por año (también se sincroniza al importar códigos explícitos).
create table private.project_counters (
  anio     integer primary key,
  last_seq integer not null
);
alter table private.project_counters enable row level security;

-- Valores por defecto desde la configuración (SECURITY DEFINER: no exige permisos sobre private).
create function private.apply_project_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.plazo_oc_dias := coalesce(new.plazo_oc_dias, private.setting_numeric('plazo_oc_dias')::integer);
  return new;
end;
$$;
revoke all on function private.apply_project_defaults() from public, anon, authenticated;

-- Correlativo PREFIJO-AAAA-NNN con prefijo y zona horaria tomados de la configuración.
create function private.assign_project_codigo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_anio integer;
  v_seq  integer;
begin
  v_anio := coalesce(
    new.anio,
    substring(new.codigo from '^[A-Z]{2,5}-([0-9]{4})-')::integer,
    extract(year from (now() at time zone private.setting_text('timezone')))::integer
  );
  new.anio := v_anio;

  if new.codigo is null then
    insert into private.project_counters (anio, last_seq) values (v_anio, 1)
    on conflict (anio) do update set last_seq = private.project_counters.last_seq + 1
    returning last_seq into v_seq;
    new.codigo := format('%s-%s-%s', private.setting_text('codigo_prefijo'), v_anio, lpad(v_seq::text, 3, '0'));
  else
    v_seq := substring(new.codigo from '^[A-Z]{2,5}-[0-9]{4}-([0-9]+)$')::integer;
    if v_seq is not null then
      insert into private.project_counters (anio, last_seq) values (v_anio, v_seq)
      on conflict (anio) do update
        set last_seq = greatest(private.project_counters.last_seq, excluded.last_seq);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.assign_project_codigo() from public, anon, authenticated;

-- IVA de Chile: 19 %. Constante legal definida en un único lugar (no es un dato de negocio editable).
create function private.iva_rate() returns numeric
language sql immutable set search_path = '' as $$ select 0.19::numeric $$;

-- IVA y total desde el neto (redondeo igual al de la planilla), salvo monto_manual = true
-- (proyectos históricos con total pero sin neto: se respetan los valores cargados).
create function private.compute_project_amounts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.monto_manual and new.valor_neto is not null then
    new.iva := round(new.valor_neto * private.iva_rate())::bigint;
    new.valor_total := new.valor_neto + new.iva;
  end if;
  return new;
end;
$$;
revoke all on function private.iva_rate(), private.compute_project_amounts() from public, anon, authenticated;

create trigger trg_a_projects_defaults before insert on public.projects
  for each row execute function private.apply_project_defaults();
create trigger trg_b_projects_codigo before insert on public.projects
  for each row execute function private.assign_project_codigo();
create trigger trg_c_projects_amounts before insert or update on public.projects
  for each row execute function private.compute_project_amounts();
create trigger trg_d_projects_touch before insert or update on public.projects
  for each row execute function private.touch_row();

create trigger trg_clients_touch before insert or update on public.clients
  for each row execute function private.touch_row();
create trigger trg_purchase_orders_touch before insert or update on public.purchase_orders
  for each row execute function private.touch_row();
create trigger trg_invoices_touch before insert or update on public.invoices
  for each row execute function private.touch_row();

-- ═══════════════════════════════════════════════════════════════
-- 9. Insumos y materiales por proyecto (base para costos y contabilidad)
--    costo_unitario es NETO (sin IVA), en la moneda de app_settings.moneda.
-- ═══════════════════════════════════════════════════════════════
create table public.project_items (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references public.projects (id) on delete cascade,
  categoria         text not null default 'material' references public.item_categories (code) on update cascade,
  codigo            text,
  descripcion       text not null check (length(btrim(descripcion)) > 0),
  unidad            text not null default 'un' references public.units (code) on update cascade,
  cantidad          numeric(14,3) not null check (cantidad > 0),
  costo_unitario    numeric(14,2) not null check (costo_unitario >= 0),
  valor             bigint generated always as (round(cantidad * costo_unitario)::bigint) stored,
  proveedor         text,
  factura_proveedor text,
  fecha             date,
  notas             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references public.profiles (id) on delete set null,
  updated_by        uuid references public.profiles (id) on delete set null,
  constraint project_items_valor_razonable check (cantidad * costo_unitario <= 1000000000000)
);
create index project_items_project_idx on public.project_items (project_id);
comment on column public.project_items.costo_unitario is 'Costo unitario NETO (sin IVA)';
comment on column public.project_items.valor is 'Cantidad × costo unitario, redondeado a entero';

create trigger trg_project_items_touch before insert or update on public.project_items
  for each row execute function private.touch_row();

-- ═══════════════════════════════════════════════════════════════
-- 9b. Seguimientos del proyecto (mismo modelo que los hitos del dashboard legal del ERP Torres Gatica)
--     Cada seguimiento registra qué se hizo y deja el estado resultante: quién tiene el proyecto,
--     de quién depende, cuál es el próximo paso y para cuándo. El trigger copia ese estado a projects,
--     así la ficha del cliente y el dashboard siempre muestran el estado vigente.
-- ═══════════════════════════════════════════════════════════════
create table public.project_updates (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references public.projects (id) on delete cascade,
  fecha              timestamptz not null default now(),
  fecha_original     timestamptz,                -- se guarda al corregir la fecha (auditoría)
  resumen            text not null check (length(btrim(resumen)) > 0),
  detalle            text,
  -- Cambios opcionales (null = sin cambio)
  traspaso_a         uuid references public.profiles (id) on delete set null,
  estado_despues     public.estado_ejecucion,
  -- Pendientes resultantes: se aplican siempre; null = nada pendiente
  esperando_a        text,
  esperando_motivo   text,
  proximo_paso       text,
  proximo_paso_fecha date,
  created_at         timestamptz not null default now(),
  created_by         uuid references public.profiles (id) on delete set null
);
create index project_updates_project_idx on public.project_updates (project_id, fecha desc);
comment on table public.project_updates is
  'Hitos de seguimiento. Un seguimiento con fecha anterior al último aplicado queda en el historial sin pisar el estado vigente.';

create function private.project_update_audit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  elsif new.fecha is distinct from old.fecha then
    new.fecha_original := coalesce(old.fecha_original, old.fecha);
  end if;
  return new;
end;
$$;
create trigger trg_project_updates_audit before insert or update on public.project_updates
  for each row execute function private.project_update_audit();

create function private.apply_project_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.projects p set
    responsable_id     = coalesce(new.traspaso_a, p.responsable_id),
    estado_ejecucion   = coalesce(new.estado_despues, p.estado_ejecucion),
    esperando_a        = new.esperando_a,
    esperando_motivo   = new.esperando_motivo,
    proximo_paso       = new.proximo_paso,
    proximo_paso_fecha = new.proximo_paso_fecha,
    last_activity_at   = new.fecha
  where p.id = new.project_id
    and (p.last_activity_at is null or new.fecha >= p.last_activity_at);
  return new;
end;
$$;
revoke all on function private.apply_project_update() from public, anon, authenticated;
create trigger trg_project_updates_apply after insert on public.project_updates
  for each row execute function private.apply_project_update();

-- ═══════════════════════════════════════════════════════════════
-- 10. Documentos (metadatos; el archivo vive en Storage)
-- ═══════════════════════════════════════════════════════════════
create table public.documents (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete restrict,
  tipo          text not null references public.document_types (code) on update cascade,
  nombre        text not null check (length(btrim(nombre)) > 0),
  storage_path  text not null unique,
  mime_type     text not null,
  size_bytes    bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  origen        public.origen_documento not null default 'subido',
  template_key  text,
  version       integer not null default 1 check (version >= 1),
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles (id) on delete set null,
  constraint documents_generado_con_plantilla check (origen = 'subido' or template_key is not null)
);
create index documents_project_idx on public.documents (project_id) where deleted_at is null;

create function private.set_document_creator() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_by := coalesce(new.created_by, (select auth.uid()));
  return new;
end;
$$;
create trigger trg_documents_creator before insert on public.documents
  for each row execute function private.set_document_creator();

-- ═══════════════════════════════════════════════════════════════
-- 11. Bitácora de seguimiento por proyecto (solo se agrega, no se edita)
-- ═══════════════════════════════════════════════════════════════
create table public.project_events (
  id         bigint generated always as identity primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  tipo       text not null check (tipo in ('creado', 'cambio', 'documento', 'item', 'comentario')),
  detalle    jsonb not null default '{}'::jsonb,
  actor_id   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index project_events_project_idx on public.project_events (project_id, created_at desc);

create function private.log_project_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_diff jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.project_events (project_id, tipo, detalle, actor_id)
    values (new.id, 'creado', jsonb_build_object('codigo', new.codigo), (select auth.uid()));
    return new;
  end if;

  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('de', o.value, 'a', n.value)), '{}'::jsonb)
    into v_diff
  from jsonb_each(to_jsonb(new)) n
  join jsonb_each(to_jsonb(old)) o on o.key = n.key
  where n.value is distinct from o.value
    and n.key not in ('updated_at', 'updated_by', 'iva', 'valor_total', 'last_activity_at');

  if v_diff <> '{}'::jsonb then
    insert into public.project_events (project_id, tipo, detalle, actor_id)
    values (new.id, 'cambio', v_diff, (select auth.uid()));
  end if;
  return new;
end;
$$;
revoke all on function private.log_project_changes() from public, anon, authenticated;

create trigger trg_projects_audit after insert or update on public.projects
  for each row execute function private.log_project_changes();

create function private.log_document_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.project_events (project_id, tipo, detalle, actor_id)
    values (new.project_id, 'documento',
            jsonb_build_object('accion', new.origen::text, 'nombre', new.nombre, 'tipo', new.tipo),
            (select auth.uid()));
  elsif new.deleted_at is distinct from old.deleted_at then
    insert into public.project_events (project_id, tipo, detalle, actor_id)
    values (new.project_id, 'documento',
            jsonb_build_object('accion', case when new.deleted_at is null then 'restaurado' else 'eliminado' end,
                               'nombre', new.nombre, 'tipo', new.tipo),
            (select auth.uid()));
  end if;
  return new;
end;
$$;
revoke all on function private.log_document_changes() from public, anon, authenticated;

create trigger trg_documents_audit after insert or update on public.documents
  for each row execute function private.log_document_changes();

create function private.log_item_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.project_items;
begin
  r := case when tg_op = 'DELETE' then old else new end;

  -- Si el proyecto se está eliminando (cascade), no hay a quién asociar el evento.
  if tg_op = 'DELETE' and not exists (select 1 from public.projects where id = r.project_id) then
    return old;
  end if;

  insert into public.project_events (project_id, tipo, detalle, actor_id)
  values (r.project_id, 'item',
          jsonb_build_object(
            'accion', case tg_op when 'INSERT' then 'agregado' when 'UPDATE' then 'editado' else 'eliminado' end,
            'descripcion', r.descripcion, 'cantidad', r.cantidad,
            'costo_unitario', r.costo_unitario, 'valor', r.valor),
          (select auth.uid()));
  return r;
end;
$$;
revoke all on function private.log_item_changes() from public, anon, authenticated;

create trigger trg_project_items_audit after insert or update or delete on public.project_items
  for each row execute function private.log_item_changes();

-- ═══════════════════════════════════════════════════════════════
-- 12. Vistas
--     security_invoker: aplican el RLS de las tablas base al usuario que consulta.
-- ═══════════════════════════════════════════════════════════════

-- 12.1 Seguimiento: replica la lógica de la planilla "Control-Temporal".
--      Desviación consciente: "N/A" cuenta como requisito cumplido (la planilla solo aceptaba "OK").
create view public.v_projects with (security_invoker = true) as
with cfg as (
  select (now() at time zone private.setting_text('timezone'))::date as hoy
),
base as (
  select
    p.id, p.codigo, p.anio, p.client_id, c.nombre as cliente_nombre,
    p.nombre, p.descripcion, p.tipo_servicio,
    p.responsable_id, r.nombre as responsable_nombre, p.prioridad,
    p.esperando_a, p.esperando_motivo, p.proximo_paso, p.proximo_paso_fecha,
    coalesce(p.last_activity_at, p.created_at) as ultima_actividad,
    (p.proximo_paso_fecha is not null and p.proximo_paso_fecha < cfg.hoy) as proximo_paso_vencido,
    lu.resumen as ultimo_seguimiento, lu.fecha as ultimo_seguimiento_fecha,
    p.cotizacion_nro, p.cotizacion_fecha, p.plazo_oc_dias,
    p.purchase_order_id, po.numero as oc_numero,
    p.probe_nro, p.valor_neto, p.iva, p.valor_total,
    p.estado_ejecucion, p.invoice_id, inv.numero as factura_numero,
    p.observaciones, p.created_at, p.updated_at,
    cfg.hoy,
    case
      when p.override_cotizacion is not null then p.override_cotizacion::text
      when nullif(btrim(p.cotizacion_nro), '') is not null then 'ok'
      else 'pendiente'
    end as est_cotizacion,
    case
      when p.override_oc is not null then p.override_oc::text
      when p.invoice_id is not null then 'ok'
      when p.purchase_order_id is not null then 'ok'
      when nullif(btrim(p.cotizacion_nro), '') is null then 'pendiente'
      when p.cotizacion_fecha is null then 'pendiente'
      when (cfg.hoy - p.cotizacion_fecha) >= p.plazo_oc_dias then 'rechazo'
      else 'pendiente'
    end as est_oc,
    case
      when p.override_probe is not null then p.override_probe::text
      when nullif(btrim(p.probe_nro), '') is not null then 'ok'
      else 'pendiente'
    end as est_probe,
    case when p.invoice_id is not null then 'facturado' else 'pendiente' end as est_facturacion,
    inv.estado_pago::text as est_pago
  from public.projects p
  cross join cfg
  join public.clients c on c.id = p.client_id
  left join public.profiles r on r.id = p.responsable_id
  left join public.purchase_orders po on po.id = p.purchase_order_id
  left join public.invoices inv on inv.id = p.invoice_id
  left join lateral (
    select u.resumen, u.fecha from public.project_updates u
    where u.project_id = p.id order by u.fecha desc limit 1
  ) lu on true
  where p.deleted_at is null
),
calc as (
  select b.*,
    case
      when b.est_pago = 'pagado' then 'pagado'
      when b.invoice_id is not null then 'facturado_por_cobrar'
      when b.est_oc = 'rechazo' then 'rechazado'
      when b.estado_ejecucion = 'suspendido' then 'suspendido'
      when b.est_cotizacion in ('ok', 'na') and b.est_oc in ('ok', 'na')
           and b.estado_ejecucion in ('ejecutado', 'na') and b.est_probe in ('ok', 'na')
        then 'listo_para_facturar'
      when b.est_cotizacion in ('ok', 'na') and b.est_oc in ('ok', 'na')
           and b.estado_ejecucion in ('ejecutado', 'na')
        then 'falta_probe'
      when b.est_cotizacion in ('ok', 'na') and b.est_oc in ('ok', 'na')
           and b.estado_ejecucion = 'en_ejecucion'
        then 'en_ejecucion'
      when b.est_cotizacion in ('ok', 'na') and b.est_oc in ('ok', 'na')
           and b.estado_ejecucion = 'pendiente'
        then 'ejecucion_pendiente'
      else 'completar_documentacion'
    end as estado_general
  from base b
)
select
  calc.*,
  case when calc.estado_general = 'facturado_por_cobrar' then coalesce(calc.valor_total, 0) else 0 end
    as monto_por_cobrar,
  case when calc.purchase_order_id is null and calc.cotizacion_fecha is not null
       then calc.hoy - calc.cotizacion_fecha end
    as dias_sin_oc
from calc;

-- 12.2 Costos y utilidad por proyecto (base para el cruce con contabilidad)
create view public.v_project_costs with (security_invoker = true) as
select
  p.id as project_id,
  p.codigo,
  p.client_id,
  count(i.id)::integer as items,
  coalesce(sum(i.valor), 0)::bigint as costo_total,
  p.valor_neto,
  case when p.valor_neto is null then null
       else (p.valor_neto - coalesce(sum(i.valor), 0))::bigint end as utilidad_estimada,
  case when coalesce(p.valor_neto, 0) > 0
       then round((p.valor_neto - coalesce(sum(i.valor), 0))::numeric / p.valor_neto * 100, 1) end as margen_pct
from public.projects p
left join public.project_items i on i.project_id = p.id
where p.deleted_at is null
group by p.id;

-- 12.3 Resumen por cliente (cabecera de la ficha del cliente y tarjetas del dashboard)
create view public.v_client_overview with (security_invoker = true) as
select
  c.id as client_id,
  c.nombre,
  c.activo,
  count(v.id)::integer as proyectos,
  count(v.id) filter (where v.estado_general not in ('pagado', 'rechazado'))::integer as proyectos_abiertos,
  coalesce(sum(v.valor_total), 0)::bigint as valor_total,
  coalesce(sum(v.monto_por_cobrar), 0)::bigint as monto_por_cobrar,
  count(v.id) filter (where v.proximo_paso_vencido)::integer as pasos_vencidos,
  max(v.ultima_actividad) as ultima_actividad
from public.clients c
left join public.v_projects v on v.client_id = c.id
where c.deleted_at is null
group by c.id;

-- ═══════════════════════════════════════════════════════════════
-- 13. Privilegios y RLS
--     anon sin acceso a nada. authenticated pasa por RLS según rol.
-- ═══════════════════════════════════════════════════════════════
alter table public.profiles        enable row level security;
alter table public.app_settings    enable row level security;
alter table public.status_catalog  enable row level security;
alter table public.service_types   enable row level security;
alter table public.document_types  enable row level security;
alter table public.item_categories enable row level security;
alter table public.units           enable row level security;
alter table public.priorities      enable row level security;
alter table public.clients         enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.invoices        enable row level security;
alter table public.projects        enable row level security;
alter table public.project_items   enable row level security;
alter table public.project_updates  enable row level security;
alter table public.documents       enable row level security;
alter table public.project_events  enable row level security;

revoke all on all tables in schema public from anon;
revoke all on public.profiles, public.app_settings, public.status_catalog, public.service_types,
              public.document_types, public.item_categories, public.units, public.priorities, public.clients,
              public.purchase_orders, public.invoices, public.projects, public.project_items, public.project_updates,
              public.documents, public.project_events, public.v_projects, public.v_project_costs,
              public.v_client_overview
  from authenticated;

grant select                         on public.profiles        to authenticated;
grant update (nombre, role, activo)  on public.profiles        to authenticated;
grant select                         on public.app_settings    to authenticated;
grant update (value)                 on public.app_settings    to authenticated;
grant select, insert, update, delete on public.status_catalog  to authenticated;
grant select, insert, update, delete on public.service_types   to authenticated;
grant select, insert, update, delete on public.document_types  to authenticated;
grant select, insert, update, delete on public.item_categories to authenticated;
grant select, insert, update, delete on public.units           to authenticated;
grant select, insert, update, delete on public.priorities      to authenticated;
grant select, insert, update, delete on public.clients         to authenticated;
grant select, insert, update, delete on public.purchase_orders to authenticated;
grant select, insert, update, delete on public.invoices        to authenticated;
grant select, insert, update, delete on public.projects        to authenticated;
grant select, insert, update, delete on public.project_items   to authenticated;
grant select, insert, update, delete on public.documents       to authenticated;
grant select, insert                 on public.project_events  to authenticated;
grant select                         on public.v_projects      to authenticated;
grant select                         on public.v_project_costs to authenticated;
grant select                         on public.v_client_overview to authenticated;
-- seguimientos: el estado resultante no se edita a posteriori (ya quedó aplicado en el proyecto)
grant select, delete                 on public.project_updates to authenticated;
grant insert (project_id, fecha, resumen, detalle, traspaso_a, estado_despues, esperando_a,
              esperando_motivo, proximo_paso, proximo_paso_fecha, created_by)
                                     on public.project_updates to authenticated;
grant update (fecha, resumen, detalle) on public.project_updates to authenticated;

-- profiles: todos los activos ven a los demás (selector de responsable); solo admin edita
create policy profiles_select on public.profiles for select to authenticated
  using ((select private.is_active_user()));
create policy profiles_update_admin on public.profiles for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- configuración y catálogos: leer = activo; escribir = admin
-- (app_settings no admite insert/delete: las claves son fijas y validadas)
create policy app_settings_select on public.app_settings for select to authenticated
  using ((select private.is_active_user()));
create policy app_settings_update on public.app_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy status_catalog_select  on public.status_catalog  for select to authenticated using ((select private.is_active_user()));
create policy status_catalog_insert  on public.status_catalog  for insert to authenticated with check ((select private.is_admin()));
create policy status_catalog_update  on public.status_catalog  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy status_catalog_delete  on public.status_catalog  for delete to authenticated using ((select private.is_admin()));

create policy service_types_select   on public.service_types   for select to authenticated using ((select private.is_active_user()));
create policy service_types_insert   on public.service_types   for insert to authenticated with check ((select private.is_admin()));
create policy service_types_update   on public.service_types   for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy service_types_delete   on public.service_types   for delete to authenticated using ((select private.is_admin()));

create policy document_types_select  on public.document_types  for select to authenticated using ((select private.is_active_user()));
create policy document_types_insert  on public.document_types  for insert to authenticated with check ((select private.is_admin()));
create policy document_types_update  on public.document_types  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy document_types_delete  on public.document_types  for delete to authenticated using ((select private.is_admin()));

create policy item_categories_select on public.item_categories for select to authenticated using ((select private.is_active_user()));
create policy item_categories_insert on public.item_categories for insert to authenticated with check ((select private.is_admin()));
create policy item_categories_update on public.item_categories for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy item_categories_delete on public.item_categories for delete to authenticated using ((select private.is_admin()));

create policy units_select           on public.units           for select to authenticated using ((select private.is_active_user()));
create policy units_insert           on public.units           for insert to authenticated with check ((select private.is_admin()));
create policy units_update           on public.units           for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy units_delete           on public.units           for delete to authenticated using ((select private.is_admin()));

create policy priorities_select      on public.priorities      for select to authenticated using ((select private.is_active_user()));
create policy priorities_insert      on public.priorities      for insert to authenticated with check ((select private.is_admin()));
create policy priorities_update      on public.priorities      for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy priorities_delete      on public.priorities      for delete to authenticated using ((select private.is_admin()));

-- clients / purchase_orders / invoices / projects: leer = activo; escribir = admin|operaciones|administracion;
-- borrar definitivo = solo admin (el borrado normal es lógico vía deleted_at)
create policy clients_select on public.clients for select to authenticated
  using ((select private.is_active_user()));
create policy clients_insert on public.clients for insert to authenticated
  with check ((select private.can_write()));
create policy clients_update on public.clients for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy clients_delete on public.clients for delete to authenticated
  using ((select private.is_admin()));

create policy purchase_orders_select on public.purchase_orders for select to authenticated
  using ((select private.is_active_user()));
create policy purchase_orders_insert on public.purchase_orders for insert to authenticated
  with check ((select private.can_write()));
create policy purchase_orders_update on public.purchase_orders for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy purchase_orders_delete on public.purchase_orders for delete to authenticated
  using ((select private.is_admin()));

create policy invoices_select on public.invoices for select to authenticated
  using ((select private.is_active_user()));
create policy invoices_insert on public.invoices for insert to authenticated
  with check ((select private.can_write()));
create policy invoices_update on public.invoices for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy invoices_delete on public.invoices for delete to authenticated
  using ((select private.is_admin()));

create policy projects_select on public.projects for select to authenticated
  using ((select private.is_active_user()));
create policy projects_insert on public.projects for insert to authenticated
  with check ((select private.can_write()));
create policy projects_update on public.projects for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy projects_delete on public.projects for delete to authenticated
  using ((select private.is_admin()));

-- ítems: son líneas de trabajo editables; quien escribe también puede quitar (queda en la bitácora)
create policy project_items_select on public.project_items for select to authenticated
  using ((select private.is_active_user()));
create policy project_items_insert on public.project_items for insert to authenticated
  with check ((select private.can_write()));
create policy project_items_update on public.project_items for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy project_items_delete on public.project_items for delete to authenticated
  using ((select private.can_write()));

-- seguimientos: cualquiera con escritura registra a su nombre; edita o borra el autor o un admin
create policy project_updates_select on public.project_updates for select to authenticated
  using ((select private.is_active_user()));
create policy project_updates_insert on public.project_updates for insert to authenticated
  with check ((select private.can_write()) and created_by = (select auth.uid()));
create policy project_updates_update on public.project_updates for update to authenticated
  using ((select private.can_write()) and (created_by = (select auth.uid()) or (select private.is_admin())))
  with check ((select private.can_write()) and (created_by = (select auth.uid()) or (select private.is_admin())));
create policy project_updates_delete on public.project_updates for delete to authenticated
  using ((select private.can_write()) and (created_by = (select auth.uid()) or (select private.is_admin())));

create policy documents_select on public.documents for select to authenticated
  using ((select private.is_active_user()));
create policy documents_insert on public.documents for insert to authenticated
  with check ((select private.can_write()));
create policy documents_update on public.documents for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy documents_delete on public.documents for delete to authenticated
  using ((select private.is_admin()));

-- project_events: lectura para activos; los usuarios solo agregan comentarios propios.
-- Los eventos automáticos los escriben los triggers (security definer). Sin update ni delete.
create policy project_events_select on public.project_events for select to authenticated
  using ((select private.is_active_user()));
create policy project_events_insert_comment on public.project_events for insert to authenticated
  with check (
    (select private.can_write())
    and tipo = 'comentario'
    and actor_id = (select auth.uid())
  );

-- ═══════════════════════════════════════════════════════════════
-- 14. Storage: bucket privado de documentos (descarga por URL firmada)
-- ═══════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-documents', 'project-documents', false, 26214400,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/msword',
    'image/jpeg',
    'image/png'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy project_documents_select on storage.objects for select to authenticated
  using (bucket_id = 'project-documents' and (select private.is_active_user()));
create policy project_documents_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-documents' and (select private.can_write()));
create policy project_documents_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-documents' and (select private.is_admin()));
