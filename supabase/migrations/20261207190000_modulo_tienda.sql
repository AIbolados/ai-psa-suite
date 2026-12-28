-- ═══════════════════════════════════════════════════════════════════════════
-- Módulo Tienda Online (administrada desde el AI PSA Suite)
-- Solo aditiva: crea store_products, store_orders y bucket store-media.
-- Reutiliza profiles, leads y helpers de autorización private.*.
-- ═══════════════════════════════════════════════════════════════════════════

create table public.store_products (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  sku                  text not null check (length(btrim(sku)) > 0),
  categoria            text not null check (categoria in ('energia', 'cctv', 'conectividad')),
  titulo_es            text not null check (length(btrim(titulo_es)) > 0),
  titulo_en            text not null default '',
  subtitulo_es         text not null default '',
  subtitulo_en         text not null default '',
  descripcion_es       text not null default '',
  descripcion_en       text not null default '',
  especificaciones_es  text[] not null default '{}',
  especificaciones_en  text[] not null default '{}',
  precio_clp           bigint not null check (precio_clp >= 0),
  stock                integer not null default 0 check (stock >= 0),
  en_stock             boolean not null default true,
  estado               text not null default 'draft' check (estado in ('published', 'draft')),
  destacado            boolean not null default false,
  garantia_dias        integer not null default 30 check (garantia_dias >= 0),
  imagen_principal     text not null default '',
  imagenes             jsonb not null default '[]'::jsonb,
  orden                integer not null default 100,
  deleted_at           timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid references public.profiles (id) on delete set null,
  updated_by           uuid references public.profiles (id) on delete set null
);

create unique index store_products_slug_uq
  on public.store_products (slug)
  where deleted_at is null;

create unique index store_products_sku_uq
  on public.store_products (sku)
  where deleted_at is null;

create index store_products_public_idx
  on public.store_products (estado, destacado desc, orden asc)
  where deleted_at is null;

create table public.store_orders (
  id                uuid primary key default gen_random_uuid(),
  codigo            text not null unique,
  cliente_nombre    text not null check (length(btrim(cliente_nombre)) > 0),
  cliente_empresa   text,
  cliente_rut       text,
  cliente_email     text not null check (length(btrim(cliente_email)) > 0),
  cliente_telefono  text,
  metodo_pago       text not null default 'transferencia' check (metodo_pago in ('transferencia', 'online')),
  estado_pago       text not null default 'pendiente' check (estado_pago in ('pendiente', 'pagado', 'despachado', 'anulado')),
  total_clp         bigint not null check (total_clp >= 0),
  items             jsonb not null default '[]'::jsonb,
  notas             text,
  lead_id           uuid references public.leads (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index store_orders_created_idx on public.store_orders (created_at desc);

-- Triggers de auditoría updated_at
create or replace function private.touch_store_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_store_products_updated
  before update on public.store_products
  for each row execute function private.touch_store_updated_at();

create trigger trg_store_orders_updated
  before update on public.store_orders
  for each row execute function private.touch_store_updated_at();

-- ═════════════════════════════════
-- Privilegios y RLS
-- ═════════════════════════════════
revoke all on public.store_products, public.store_orders from anon, authenticated;

alter table public.store_products enable row level security;
alter table public.store_orders   enable row level security;

-- Usuarios activos del ERP leen todo el catálogo; can_write() crea/edita/soft-delete; solo admin borra físico.
grant select, insert, update, delete on public.store_products to authenticated;
create policy store_products_select on public.store_products for select to authenticated
  using ((select private.is_active_user()));
create policy store_products_insert on public.store_products for insert to authenticated
  with check ((select private.can_write()));
create policy store_products_update on public.store_products for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy store_products_delete on public.store_products for delete to authenticated
  using ((select private.is_admin()));

-- Pedidos web: el ERP lee y gestiona estados; el alta entra desde el Worker vía service_role.
grant select, update on public.store_orders to authenticated;
create policy store_orders_select on public.store_orders for select to authenticated
  using ((select private.is_active_user()));
create policy store_orders_update on public.store_orders for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));

-- ═════════════════════════════════
-- Storage público de lectura para fotos de la tienda (escritura restringida por RLS)
-- ═════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'store-media',
  'store-media',
  true,
  5242880,
  array['image/webp', 'image/jpeg', 'image/png', 'image/avif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy store_media_public_read on storage.objects for select to public
  using (bucket_id = 'store-media');

create policy store_media_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'store-media'
    and (select private.can_write())
    and name ~ '^[a-z0-9-]+/[a-zA-Z0-9._-]+$'
  );

create policy store_media_update on storage.objects for update to authenticated
  using (bucket_id = 'store-media' and (select private.can_write()))
  with check (bucket_id = 'store-media' and (select private.can_write()));

create policy store_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'store-media' and (select private.can_write()));
