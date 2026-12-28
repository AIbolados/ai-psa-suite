-- ═══════════════════════════════════════════════════════════════════════════
-- Módulo Leads (embudo comercial) integrado al ERP.
-- Solo aditiva: no modifica tablas existentes. Reutiliza clients, service_types,
-- status_catalog, profiles y el esquema de autorización (private.*).
--   1. Catálogos      2. Tablas       3. Triggers y bitácora
--   4. Conversión a cliente           5. Privilegios y RLS
-- ═══════════════════════════════════════════════════════════════════════════

-- ═════════════════════════════════
-- 1. Catálogos (editables sin migraciones)
-- ═════════════════════════════════
-- Etapas del embudo y sentimiento: viven en status_catalog (la lógica usa el código).
insert into public.status_catalog (grupo, codigo, etiqueta, tono, orden) values
  ('lead_etapa', 'nuevo',         'Nuevo',            'info',    1),
  ('lead_etapa', 'contactado',    'Contactado',       'info',    2),
  ('lead_etapa', 'en_espera',     'En espera',        'warn',    3),
  ('lead_etapa', 'reunion',       'Reunión pendiente','warn',    4),
  ('lead_etapa', 'sin_respuesta', 'Sin respuesta',    'neutral', 5),
  ('lead_etapa', 'ganado',        'Ganado',           'ok',      6),
  ('lead_etapa', 'descartado',    'Descartado',       'bad',     7),
  ('lead_sentimiento', 'entusiasta', 'Entusiasta', 'ok',      1),
  ('lead_sentimiento', 'neutral',    'Neutral',    'neutral', 2),
  ('lead_sentimiento', 'dudoso',     'Dudoso',     'warn',    3),
  ('lead_sentimiento', 'frio',       'Frío',       'neutral', 4),
  ('lead_sentimiento', 'molesto',    'Molesto',    'bad',     5)
on conflict (grupo, codigo) do nothing;

create table public.lead_channels (
  code   text primary key check (code ~ '^[a-z0-9_]+$'),
  label  text not null check (length(btrim(label)) > 0),
  orden  integer not null default 0,
  activo boolean not null default true
);
insert into public.lead_channels (code, label, orden) values
  ('web',        'Formulario web', 1),
  ('whatsapp',   'WhatsApp',       2),
  ('email',      'Correo',         3),
  ('instagram',  'Instagram',      4),
  ('facebook',   'Facebook',       5),
  ('google_ads', 'Google Ads',     6),
  ('telefono',   'Teléfono',       7),
  ('referido',   'Referido',       8),
  ('manual',     'Manual',         9),
  ('otro',       'Otro',           99);

-- ═════════════════════════════════
-- 2. Tablas
-- ═════════════════════════════════
create table public.leads (
  id                 uuid primary key default gen_random_uuid(),
  nombre             text not null check (length(btrim(nombre)) > 0),
  empresa            text,
  email              text,
  telefono           text,
  rut                text,
  canal              text not null default 'manual' references public.lead_channels (code) on update cascade,
  etapa              text not null default 'nuevo' check (etapa ~ '^[a-z0-9_]+$'),
  servicio           text not null default 'otro' references public.service_types (code) on update cascade,
  asunto             text,
  mensaje            text,                       -- consulta original del prospecto
  presupuesto        text,
  score              integer not null default 50 check (score between 0 and 100),
  sentimiento        text not null default 'neutral' check (sentimiento ~ '^[a-z0-9_]+$'),
  resumen            text,                       -- resumen de la conversación (IA o manual)
  proximo_paso       text,
  proximo_paso_fecha date,
  responsable_id     uuid references public.profiles (id) on delete set null,
  client_id          uuid references public.clients (id) on delete set null,
  convertido_at      timestamptz,
  origen             text,                       -- URL o dominio de origen
  referencia_externa text,                       -- p. ej. 'chatwoot:123' (ingesta idempotente)
  ia                 jsonb not null default '{}'::jsonb,   -- clasificación y proyecto sugerido
  metadata           jsonb not null default '{}'::jsonb,   -- UTM, campos extra del formulario
  ultimo_contacto_at timestamptz,
  deleted_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles (id) on delete set null,
  updated_by         uuid references public.profiles (id) on delete set null,
  constraint leads_convertido_coherente check ((client_id is null) or (convertido_at is not null))
);
create unique index leads_referencia_uq on public.leads (referencia_externa)
  where referencia_externa is not null and deleted_at is null;
create index leads_etapa_idx        on public.leads (etapa)          where deleted_at is null;
create index leads_client_idx       on public.leads (client_id)      where client_id is not null;
create index leads_responsable_idx  on public.leads (responsable_id) where responsable_id is not null;
create index leads_created_idx      on public.leads (created_at desc) where deleted_at is null;

create table public.lead_messages (
  id                 uuid primary key default gen_random_uuid(),
  lead_id            uuid not null references public.leads (id) on delete cascade,
  direccion          text not null check (direccion in ('entrante', 'saliente', 'interno')),
  canal              text references public.lead_channels (code) on update cascade,
  contenido          text not null check (length(btrim(contenido)) > 0 and length(contenido) <= 10000),
  autor_id           uuid references public.profiles (id) on delete set null,
  referencia_externa text,
  created_at         timestamptz not null default now()
);
create index lead_messages_lead_idx on public.lead_messages (lead_id, created_at);
create unique index lead_messages_referencia_uq on public.lead_messages (lead_id, referencia_externa)
  where referencia_externa is not null;

-- Línea de tiempo / bitácora del lead (inmutable para los usuarios).
create table public.lead_events (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references public.leads (id) on delete cascade,
  tipo       text not null check (tipo in ('creado', 'etapa', 'cambio', 'nota', 'asignado', 'convertido', 'ia', 'alerta')),
  detalle    jsonb not null default '{}'::jsonb,
  actor_id   uuid references public.profiles (id) on delete set null,
  actor      text not null default 'usuario' check (actor in ('usuario', 'sistema', 'ia', 'webhook')),
  created_at timestamptz not null default now()
);
create index lead_events_lead_idx on public.lead_events (lead_id, created_at desc);

create table public.lead_alerts (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references public.leads (id) on delete cascade,
  tipo       text not null check (length(btrim(tipo)) > 0),
  mensaje    text not null check (length(btrim(mensaje)) > 0),
  leida      boolean not null default false,
  created_at timestamptz not null default now()
);
create index lead_alerts_pendientes_idx on public.lead_alerts (created_at desc) where not leida;

-- Consumo de IA (analítica de costos). Solo lo escribe el servidor (service role).
create table public.lead_llm_usage (
  id               uuid primary key default gen_random_uuid(),
  lead_id          uuid references public.leads (id) on delete set null,
  proveedor        text not null,
  modelo           text not null,
  tokens_entrada   integer not null default 0 check (tokens_entrada >= 0),
  tokens_salida    integer not null default 0 check (tokens_salida >= 0),
  latencia_ms      integer check (latencia_ms is null or latencia_ms >= 0),
  ok               boolean not null default true,
  created_at       timestamptz not null default now()
);
create index lead_llm_usage_created_idx on public.lead_llm_usage (created_at desc);

-- ═════════════════════════════════
-- 3. Triggers y bitácora
-- ═════════════════════════════════
-- La etapa y el sentimiento deben existir en status_catalog (los catálogos son editables).
create function private.validate_lead_catalogs() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.status_catalog where grupo = 'lead_etapa' and codigo = new.etapa) then
    raise exception 'Etapa de lead inválida: %', new.etapa using errcode = '23514';
  end if;
  if not exists (select 1 from public.status_catalog where grupo = 'lead_sentimiento' and codigo = new.sentimiento) then
    raise exception 'Sentimiento de lead inválido: %', new.sentimiento using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_lead_catalogs() from public, anon, authenticated;

create trigger trg_a_leads_validate before insert or update on public.leads
  for each row execute function private.validate_lead_catalogs();
create trigger trg_b_leads_touch before insert or update on public.leads
  for each row execute function private.touch_row();

create function private.log_lead_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_diff  jsonb;
  v_actor uuid := (select auth.uid());
  v_who   text := case when (select auth.uid()) is null then 'sistema' else 'usuario' end;
begin
  if tg_op = 'INSERT' then
    insert into public.lead_events (lead_id, tipo, detalle, actor_id, actor)
    values (new.id, 'creado', jsonb_build_object('canal', new.canal, 'servicio', new.servicio), v_actor, v_who);
    return new;
  end if;

  if new.etapa is distinct from old.etapa then
    insert into public.lead_events (lead_id, tipo, detalle, actor_id, actor)
    values (new.id, 'etapa', jsonb_build_object('de', old.etapa, 'a', new.etapa), v_actor, v_who);
  end if;

  if new.responsable_id is distinct from old.responsable_id then
    insert into public.lead_events (lead_id, tipo, detalle, actor_id, actor)
    values (new.id, 'asignado', jsonb_build_object('de', old.responsable_id, 'a', new.responsable_id), v_actor, v_who);
  end if;

  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('de', o.value, 'a', n.value)), '{}'::jsonb)
    into v_diff
  from jsonb_each(to_jsonb(new)) n
  join jsonb_each(to_jsonb(old)) o on o.key = n.key
  where n.value is distinct from o.value
    and n.key not in ('updated_at', 'updated_by', 'etapa', 'responsable_id', 'ia', 'metadata',
                      'ultimo_contacto_at', 'client_id', 'convertido_at');

  if v_diff <> '{}'::jsonb then
    insert into public.lead_events (lead_id, tipo, detalle, actor_id, actor)
    values (new.id, 'cambio', v_diff, v_actor, v_who);
  end if;
  return new;
end;
$$;
revoke all on function private.log_lead_changes() from public, anon, authenticated;

create trigger trg_leads_audit after insert or update on public.leads
  for each row execute function private.log_lead_changes();

-- Un mensaje entrante o saliente actualiza el último contacto del lead.
create function private.touch_lead_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.direccion in ('entrante', 'saliente') then
    update public.leads set ultimo_contacto_at = new.created_at where id = new.lead_id;
  end if;
  return new;
end;
$$;
revoke all on function private.touch_lead_contact() from public, anon, authenticated;

create trigger trg_lead_messages_contact after insert on public.lead_messages
  for each row execute function private.touch_lead_contact();

-- ═════════════════════════════════
-- 4. Conversión de lead a cliente (atómica)
--    security definer porque escribe en lead_events (bitácora inmutable para usuarios);
--    la autorización se comprueba explícitamente con private.can_write().
-- ═════════════════════════════════
-- Enlaza el lead con un cliente existente (por RUT, luego por nombre) o crea uno nuevo.
-- En clientes existentes solo completa campos vacíos. Marca el lead como ganado.
create function public.convertir_lead_a_cliente(p_lead_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_lead      public.leads%rowtype;
  v_nombre    text;
  v_contacto  text;
  v_client    uuid;
  v_creado    boolean := false;
begin
  if not (select private.can_write()) then
    raise exception 'No tienes permiso para convertir leads.' using errcode = '42501';
  end if;

  select * into v_lead from public.leads where id = p_lead_id and deleted_at is null for update;
  if not found then
    raise exception 'Lead no encontrado.' using errcode = 'P0002';
  end if;
  if v_lead.client_id is not null then
    return v_lead.client_id;   -- idempotente
  end if;

  v_nombre   := coalesce(nullif(btrim(v_lead.empresa), ''), btrim(v_lead.nombre));
  v_contacto := case when nullif(btrim(v_lead.empresa), '') is not null then btrim(v_lead.nombre) end;

  -- 1) por RUT, 2) por nombre exacto (sin distinguir mayúsculas)
  if nullif(btrim(v_lead.rut), '') is not null then
    select id into v_client from public.clients
    where deleted_at is null and rut = btrim(v_lead.rut) order by created_at limit 1;
  end if;
  if v_client is null then
    select id into v_client from public.clients
    where deleted_at is null and lower(btrim(nombre)) = lower(v_nombre) limit 1;
  end if;

  if v_client is not null then
    update public.clients c set
      rut               = coalesce(c.rut, nullif(btrim(v_lead.rut), '')),
      contacto_nombre   = coalesce(c.contacto_nombre, v_contacto),
      contacto_email    = coalesce(c.contacto_email, nullif(btrim(v_lead.email), '')),
      contacto_telefono = coalesce(c.contacto_telefono, nullif(btrim(v_lead.telefono), ''))
    where c.id = v_client;
  else
    begin
      insert into public.clients (nombre, rut, contacto_nombre, contacto_email, contacto_telefono, notas)
      values (v_nombre, nullif(btrim(v_lead.rut), ''), v_contacto, nullif(btrim(v_lead.email), ''),
              nullif(btrim(v_lead.telefono), ''), 'Origen: lead ' || v_lead.id::text)
      returning id into v_client;
      v_creado := true;
    exception when unique_violation then
      -- otro usuario creó el mismo cliente en paralelo: se enlaza con ese
      select id into v_client from public.clients
      where deleted_at is null and lower(btrim(nombre)) = lower(v_nombre) limit 1;
      if v_client is null then raise; end if;
    end;
  end if;

  update public.leads
     set client_id = v_client,
         convertido_at = now(),
         etapa = case when etapa = 'descartado' then etapa else 'ganado' end
   where id = p_lead_id;

  insert into public.lead_events (lead_id, tipo, detalle, actor_id, actor)
  values (p_lead_id, 'convertido',
          jsonb_build_object('client_id', v_client, 'cliente_creado', v_creado),
          (select auth.uid()), 'usuario');

  return v_client;
end;
$$;
revoke all on function public.convertir_lead_a_cliente(uuid) from public, anon;
grant execute on function public.convertir_lead_a_cliente(uuid) to authenticated;

-- ═════════════════════════════════
-- 5. Privilegios y RLS
--    Leer = usuario activo; escribir = admin|operaciones|administracion;
--    borrar definitivo = solo admin (el normal es lógico vía deleted_at).
-- ═════════════════════════════════
revoke all on public.lead_channels, public.leads, public.lead_messages, public.lead_events,
              public.lead_alerts, public.lead_llm_usage from anon, authenticated;

alter table public.lead_channels  enable row level security;
alter table public.leads          enable row level security;
alter table public.lead_messages  enable row level security;
alter table public.lead_events    enable row level security;
alter table public.lead_alerts    enable row level security;
alter table public.lead_llm_usage enable row level security;

grant select, insert, update, delete on public.lead_channels to authenticated;
create policy lead_channels_select on public.lead_channels for select to authenticated
  using ((select private.is_active_user()));
create policy lead_channels_insert on public.lead_channels for insert to authenticated
  with check ((select private.is_admin()));
create policy lead_channels_update on public.lead_channels for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy lead_channels_delete on public.lead_channels for delete to authenticated
  using ((select private.is_admin()));

grant select, insert, update, delete on public.leads to authenticated;
create policy leads_select on public.leads for select to authenticated
  using ((select private.is_active_user()));
create policy leads_insert on public.leads for insert to authenticated
  with check ((select private.can_write()));
create policy leads_update on public.leads for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy leads_delete on public.leads for delete to authenticated
  using ((select private.is_admin()));

-- Mensajes: los usuarios solo registran salientes/internos propios; los entrantes los inserta el servidor.
grant select on public.lead_messages to authenticated;
grant insert (lead_id, direccion, canal, contenido, autor_id) on public.lead_messages to authenticated;
create policy lead_messages_select on public.lead_messages for select to authenticated
  using ((select private.is_active_user()));
create policy lead_messages_insert on public.lead_messages for insert to authenticated
  with check ((select private.can_write()) and direccion in ('saliente', 'interno')
              and autor_id = (select auth.uid()));

-- Bitácora: inmutable. Los usuarios solo agregan notas a su nombre; el resto lo escriben los triggers.
grant select on public.lead_events to authenticated;
grant insert (lead_id, tipo, detalle, actor_id) on public.lead_events to authenticated;
create policy lead_events_select on public.lead_events for select to authenticated
  using ((select private.is_active_user()));
create policy lead_events_insert on public.lead_events for insert to authenticated
  with check ((select private.can_write()) and tipo = 'nota' and actor_id = (select auth.uid()));

grant select on public.lead_alerts to authenticated;
grant update (leida) on public.lead_alerts to authenticated;
create policy lead_alerts_select on public.lead_alerts for select to authenticated
  using ((select private.is_active_user()));
create policy lead_alerts_update on public.lead_alerts for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));

grant select on public.lead_llm_usage to authenticated;
create policy lead_llm_usage_select on public.lead_llm_usage for select to authenticated
  using ((select private.is_active_user()));
