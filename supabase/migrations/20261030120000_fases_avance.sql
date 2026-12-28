-- AI PSA Suite — etapas (fases) del proyecto y avance porcentual por ítem
-- Las etapas salen de las secciones del presupuesto y son editables (agregar, renombrar, ordenar, borrar).
-- Cada ítem parte en 0 % y se avanza manualmente (0–100). Etapa = promedio simple de sus ítems;
-- proyecto = promedio simple de sus etapas con ítems. Sin ponderar por costo (los costos se planifican después).

create table public.project_phases (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  nombre     text not null check (length(btrim(nombre)) > 0),
  orden      integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  constraint project_phases_id_project_uk unique (id, project_id)
);
create unique index project_phases_nombre_uk on public.project_phases (project_id, lower(btrim(nombre)));
create index project_phases_project_idx on public.project_phases (project_id, orden, created_at);

create trigger trg_project_phases_touch before insert or update on public.project_phases
  for each row execute function private.touch_row();

-- El ítem solo puede pertenecer a una etapa de su mismo proyecto; una etapa con ítems no se borra
-- (hay que moverlos o quitarlos antes). phase_id nulo = "Sin etapa".
alter table public.project_items
  add column phase_id   uuid,
  add column avance_pct smallint not null default 0 check (avance_pct between 0 and 100),
  add constraint project_items_phase_fk foreign key (phase_id, project_id)
    references public.project_phases (id, project_id) on delete restrict;
create index project_items_phase_idx on public.project_items (phase_id);
comment on column public.project_items.avance_pct is 'Avance de la partida, 0–100 (entero). Parte en 0.';

-- La bitácora de ítems ahora registra el avance (y el valor anterior al cambiar)
create or replace function private.log_item_changes() returns trigger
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
            'costo_unitario', r.costo_unitario, 'valor', r.valor,
            'avance_pct', r.avance_pct)
          || case when tg_op = 'UPDATE' and new.avance_pct is distinct from old.avance_pct
                  then jsonb_build_object('avance_anterior', old.avance_pct) else '{}'::jsonb end,
          (select auth.uid()));
  return r;
end;
$$;

-- Avance por etapa. Los ítems sin etapa se agrupan en una fila virtual "Sin etapa" (phase_id nulo, al final).
create view public.v_phase_progress with (security_invoker = true) as
select
  ph.id as phase_id, ph.project_id, ph.nombre, ph.orden,
  count(i.id)::integer as items,
  case when count(i.id) = 0 then 0 else round(avg(i.avance_pct), 1) end as avance_pct
from public.project_phases ph
left join public.project_items i on i.phase_id = ph.id
group by ph.id
union all
select null::uuid, i.project_id, 'Sin etapa', 2147483647,
       count(*)::integer, round(avg(i.avance_pct), 1)
from public.project_items i
where i.phase_id is null
group by i.project_id;

-- Avance total por proyecto (promedio de las etapas que tienen ítems)
create view public.v_project_progress with (security_invoker = true) as
select
  p.id as project_id,
  (count(pp.items) filter (where pp.items > 0))::integer as etapas,
  coalesce(sum(pp.items), 0)::integer as items,
  coalesce(round(avg(pp.avance_pct) filter (where pp.items > 0), 1), 0) as avance_pct
from public.projects p
left join public.v_phase_progress pp on pp.project_id = p.id
where p.deleted_at is null
group by p.id;

alter table public.project_phases enable row level security;
revoke all on public.project_phases, public.v_phase_progress, public.v_project_progress from authenticated;
grant select, insert, update, delete on public.project_phases to authenticated;
grant select on public.v_phase_progress, public.v_project_progress to authenticated;

create policy project_phases_select on public.project_phases for select to authenticated
  using ((select private.is_active_user()));
create policy project_phases_insert on public.project_phases for insert to authenticated
  with check ((select private.can_write()));
create policy project_phases_update on public.project_phases for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));
create policy project_phases_delete on public.project_phases for delete to authenticated
  using ((select private.can_write()));
