-- AI PSA Suite — informe del Site (actividades, materiales, gastos) sobre project_items
-- Sin tablas nuevas: cada fila del informe es una partida con origen 'informe'. El presupuesto sigue siendo
-- origen 'presupuesto' y es lo único que suma a v_project_costs (así no se duplican costos).
-- La carga es idempotente (clave_externa) y atómica (aplicar_informe_site).

-- ── 1. Proyecto: nombre con que el Site conoce al proyecto (casa las importaciones) ───────────────
alter table public.projects add column codigo_externo text
  check (codigo_externo is null or length(btrim(codigo_externo)) > 0);
create unique index projects_codigo_externo_uk on public.projects (lower(btrim(codigo_externo)))
  where codigo_externo is not null;
comment on column public.projects.codigo_externo is 'Nombre del proyecto en el Site (ej. Acme_PlantaNorte_CCDD). Único.';

-- ── 2. Catálogos: unidad y categorías que usa el informe (editables desde Configuración) ──────────
insert into public.units (code, label, orden) values ('tira', 'Tira', 8) on conflict (code) do nothing;
insert into public.item_categories (code, label, orden, activo) values
  ('alojamiento',  'Alojamiento',  6, false),
  ('alimentacion', 'Alimentación', 7, false)
on conflict (code) do nothing;

-- ── 3. project_items: columnas de ejecución ───────────────────────────────────────────────────────
alter table public.project_items
  add column origen             text not null default 'presupuesto' check (origen in ('presupuesto', 'informe')),
  add column clave_externa      text check (clave_externa is null or length(btrim(clave_externa)) > 0),
  add column cuenta_avance      boolean not null default true,
  add column cantidad_recibida  numeric(14,3) check (cantidad_recibida  is null or cantidad_recibida  >= 0),
  add column cantidad_real      numeric(14,3) check (cantidad_real      is null or cantidad_real      >= 0),
  add column cantidad_devuelta  numeric(14,3) check (cantidad_devuelta  is null or cantidad_devuelta  >= 0),
  add column costo_real         bigint        check (costo_real         is null or costo_real         >= 0),
  add column fecha_inicio_prog  date,
  add column fecha_fin_prog     date,
  add column fecha_inicio_real  date,
  add column fecha_fin_real     date,
  add column comprobante        text;
create unique index project_items_clave_externa_uk on public.project_items (project_id, clave_externa)
  where clave_externa is not null;
comment on column public.project_items.origen is 'presupuesto = costo planificado de la cotización; informe = ejecución cargada desde el informe del Site';
comment on column public.project_items.cantidad is 'Cantidad prevista (en el informe: horas previstas o cantidad prevista)';
comment on column public.project_items.cantidad_real is 'Mano de obra: horas reales. Material: cantidad consumida. Nulo = sin registro';
comment on column public.project_items.costo_real is 'Solo gastos: costo real CLP neto. Mano de obra y materiales se valoran con cantidad_real × costo_unitario';
comment on column public.project_items.cuenta_avance is 'false = no entra al promedio de avance (materiales y gastos)';

-- ── 4. Costos del presupuesto: solo origen presupuesto (mismas cifras que antes) ──────────────────
create or replace view public.v_project_costs with (security_invoker = true) as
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
left join public.project_items i on i.project_id = p.id and i.origen = 'presupuesto'
where p.deleted_at is null
group by p.id;

-- ── 5. Avance: si el proyecto tiene informe, solo cuentan sus actividades; si no, las partidas ────
create view public.v_items_avance with (security_invoker = true) as
select i.id, i.project_id, i.phase_id, i.descripcion, i.avance_pct, i.created_at
from public.project_items i
where i.cuenta_avance
  and (i.origen = 'informe'
       or not exists (select 1 from public.project_items x
                      where x.project_id = i.project_id and x.origen = 'informe' and x.cuenta_avance));

create or replace view public.v_phase_progress with (security_invoker = true) as
select
  ph.id as phase_id, ph.project_id, ph.nombre, ph.orden,
  count(i.id)::integer as items,
  case when count(i.id) = 0 then 0 else round(avg(i.avance_pct), 1) end as avance_pct
from public.project_phases ph
left join public.v_items_avance i on i.phase_id = ph.id
group by ph.id
union all
select null::uuid, i.project_id, 'Sin etapa', 2147483647,
       count(*)::integer, round(avg(i.avance_pct), 1)
from public.v_items_avance i
where i.phase_id is null
group by i.project_id;

-- ── 6. Informe por proyecto (previsto, real, desviación, avance, alertas de calidad de datos) ─────
create view public.v_project_informe with (security_invoker = true) as
with it as (
  select i.*,
    case
      when i.categoria = 'mano_obra'                       then round(coalesce(i.cantidad_real, i.cantidad) * i.costo_unitario)::bigint
      when i.categoria in ('material', 'insumo', 'equipo') then round(coalesce(i.cantidad_real, 0) * i.costo_unitario)::bigint
      else coalesce(i.costo_real, 0)
    end as real_clp,
    case when i.categoria = 'mano_obra' then 'mano_obra'
         when i.categoria in ('material', 'insumo', 'equipo') then 'materiales'
         else 'gastos' end as grupo
  from public.project_items i
  where i.origen = 'informe'
)
select
  p.id as project_id,
  count(it.id)::integer as items,
  coalesce(sum(it.valor), 0)::bigint as costo_previsto,
  coalesce(sum(it.real_clp), 0)::bigint as costo_real,
  (coalesce(sum(it.real_clp), 0) - coalesce(sum(it.valor), 0))::bigint as desviacion,
  coalesce(sum(it.valor)    filter (where it.grupo = 'mano_obra'), 0)::bigint as previsto_mano_obra,
  coalesce(sum(it.real_clp) filter (where it.grupo = 'mano_obra'), 0)::bigint as real_mano_obra,
  coalesce(sum(it.valor)    filter (where it.grupo = 'materiales'), 0)::bigint as previsto_materiales,
  coalesce(sum(it.real_clp) filter (where it.grupo = 'materiales'), 0)::bigint as real_materiales,
  coalesce(sum(it.valor)    filter (where it.grupo = 'gastos'), 0)::bigint as previsto_gastos,
  coalesce(sum(it.real_clp) filter (where it.grupo = 'gastos'), 0)::bigint as real_gastos,
  (count(it.id) filter (where it.grupo = 'mano_obra'))::integer as actividades,
  (count(it.id) filter (where it.grupo = 'mano_obra' and it.avance_pct = 100))::integer as actividades_terminadas,
  (count(it.id) filter (where it.grupo = 'mano_obra' and it.avance_pct < 100
                          and it.fecha_fin_prog < current_date))::integer as actividades_atrasadas,
  (count(it.id) filter (where it.grupo = 'mano_obra' and it.cantidad_real is null))::integer as mo_sin_horas_reales,
  (count(it.id) filter (where it.grupo = 'gastos' and coalesce(btrim(it.comprobante), '') = ''))::integer as gastos_sin_comprobante
from public.projects p
left join it on it.project_id = p.id
where p.deleted_at is null
group by p.id;

-- ── 7. Aplicar un informe (idempotente y atómico) ─────────────────────────────────────────────────
-- p_payload: {"actividades":[…], "materiales":[…], "gastos":[…]} ya validado por la app. Es SECURITY INVOKER:
-- la RLS de project_items/project_phases decide quién puede escribir. El informe es una foto completa:
-- lo que ya no viene en el archivo se elimina (queda en la bitácora de eventos).
create function public.aplicar_informe_site(p_project_id uuid, p_payload jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_fase uuid;
  v_del integer := 0;
  v_n integer;
begin
  if not exists (select 1 from public.projects where id = p_project_id and deleted_at is null) then
    raise exception 'Proyecto inexistente' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Payload inválido' using errcode = '22023';
  end if;

  select id into v_fase from public.project_phases
   where project_id = p_project_id and lower(btrim(nombre)) = 'actividades';
  if v_fase is null then
    insert into public.project_phases (project_id, nombre, orden)
    values (p_project_id, 'Actividades', coalesce((select max(orden) from public.project_phases where project_id = p_project_id), 0) + 1)
    returning id into v_fase;
  end if;

  -- Actividades → mano de obra (cantidad = horas previstas; costo_unitario = costo por hora)
  with src as (
    select * from jsonb_to_recordset(coalesce(p_payload -> 'actividades', '[]'::jsonb)) as x(
      clave text, descripcion text, responsable text, horas numeric, horas_reales numeric, costo_hora numeric,
      avance_pct integer, ini_prog date, fin_prog date, ini_real date, fin_real date, notas text)
  ), up as (
    insert into public.project_items as t (project_id, categoria, descripcion, unidad, cantidad, costo_unitario, proveedor, notas,
        origen, clave_externa, cuenta_avance, phase_id, avance_pct, cantidad_real,
        fecha_inicio_prog, fecha_fin_prog, fecha_inicio_real, fecha_fin_real)
    select p_project_id, 'mano_obra', s.descripcion, 'hh', s.horas, s.costo_hora, s.responsable, s.notas,
           'informe', s.clave, true, v_fase, s.avance_pct, s.horas_reales,
           s.ini_prog, s.fin_prog, s.ini_real, s.fin_real
    from src s
    on conflict (project_id, clave_externa) where clave_externa is not null do update set
      categoria = excluded.categoria, descripcion = excluded.descripcion, unidad = excluded.unidad, cantidad = excluded.cantidad,
      costo_unitario = excluded.costo_unitario, proveedor = excluded.proveedor, notas = excluded.notas,
      cuenta_avance = excluded.cuenta_avance, phase_id = excluded.phase_id, avance_pct = excluded.avance_pct,
      cantidad_real = excluded.cantidad_real, fecha_inicio_prog = excluded.fecha_inicio_prog,
      fecha_fin_prog = excluded.fecha_fin_prog, fecha_inicio_real = excluded.fecha_inicio_real,
      fecha_fin_real = excluded.fecha_fin_real
    where (t.categoria, t.descripcion, t.unidad, t.cantidad, t.costo_unitario, t.proveedor, t.notas, t.cuenta_avance, t.phase_id,
           t.avance_pct, t.cantidad_real, t.fecha_inicio_prog, t.fecha_fin_prog, t.fecha_inicio_real, t.fecha_fin_real)
          is distinct from
          (excluded.categoria, excluded.descripcion, excluded.unidad, excluded.cantidad, excluded.costo_unitario, excluded.proveedor,
           excluded.notas, excluded.cuenta_avance, excluded.phase_id, excluded.avance_pct, excluded.cantidad_real,
           excluded.fecha_inicio_prog, excluded.fecha_fin_prog, excluded.fecha_inicio_real, excluded.fecha_fin_real)
    returning 1
  )
  select count(*) into v_n from up;

  -- Materiales (cantidad = prevista; real = consumida × costo unitario)
  with src as (
    select * from jsonb_to_recordset(coalesce(p_payload -> 'materiales', '[]'::jsonb)) as x(
      clave text, descripcion text, unidad text, prevista numeric, recibida numeric, consumida numeric, devuelta numeric,
      costo_unitario numeric, notas text)
  ), up as (
    insert into public.project_items as t (project_id, categoria, descripcion, unidad, cantidad, costo_unitario, notas,
        origen, clave_externa, cuenta_avance, cantidad_recibida, cantidad_real, cantidad_devuelta)
    select p_project_id, 'material', s.descripcion, s.unidad, s.prevista, s.costo_unitario, s.notas,
           'informe', s.clave, false, s.recibida, s.consumida, s.devuelta
    from src s
    on conflict (project_id, clave_externa) where clave_externa is not null do update set
      descripcion = excluded.descripcion, unidad = excluded.unidad, cantidad = excluded.cantidad,
      costo_unitario = excluded.costo_unitario, notas = excluded.notas, cantidad_recibida = excluded.cantidad_recibida,
      cantidad_real = excluded.cantidad_real, cantidad_devuelta = excluded.cantidad_devuelta
    where (t.descripcion, t.unidad, t.cantidad, t.costo_unitario, t.notas, t.cantidad_recibida, t.cantidad_real, t.cantidad_devuelta)
          is distinct from
          (excluded.descripcion, excluded.unidad, excluded.cantidad, excluded.costo_unitario, excluded.notas,
           excluded.cantidad_recibida, excluded.cantidad_real, excluded.cantidad_devuelta)
    returning 1
  )
  select count(*) into v_n from up;

  -- Gastos (cantidad 1; costo_unitario = previsto; costo_real = real)
  with src as (
    select * from jsonb_to_recordset(coalesce(p_payload -> 'gastos', '[]'::jsonb)) as x(
      clave text, descripcion text, responsable text, categoria text, fecha date, previsto numeric, real numeric,
      comprobante text, notas text)
  ), up as (
    insert into public.project_items as t (project_id, categoria, descripcion, unidad, cantidad, costo_unitario, proveedor, notas,
        fecha, origen, clave_externa, cuenta_avance, costo_real, comprobante)
    select p_project_id, s.categoria, s.descripcion, 'gl', 1, s.previsto, s.responsable, s.notas,
           s.fecha, 'informe', s.clave, false, s.real, s.comprobante
    from src s
    on conflict (project_id, clave_externa) where clave_externa is not null do update set
      categoria = excluded.categoria, descripcion = excluded.descripcion, costo_unitario = excluded.costo_unitario,
      proveedor = excluded.proveedor, notas = excluded.notas, fecha = excluded.fecha,
      costo_real = excluded.costo_real, comprobante = excluded.comprobante
    where (t.categoria, t.descripcion, t.costo_unitario, t.proveedor, t.notas, t.fecha, t.costo_real, t.comprobante)
          is distinct from
          (excluded.categoria, excluded.descripcion, excluded.costo_unitario, excluded.proveedor, excluded.notas,
           excluded.fecha, excluded.costo_real, excluded.comprobante)
    returning 1
  )
  select count(*) into v_n from up;

  -- Foto completa: lo que ya no viene en el archivo se elimina
  with claves as (
    select x ->> 'clave' as clave
    from jsonb_array_elements(coalesce(p_payload -> 'actividades', '[]'::jsonb)
                              || coalesce(p_payload -> 'materiales', '[]'::jsonb)
                              || coalesce(p_payload -> 'gastos', '[]'::jsonb)) x
  ), del as (
    delete from public.project_items t
     where t.project_id = p_project_id and t.origen = 'informe'
       and not exists (select 1 from claves c where c.clave = t.clave_externa)
    returning 1
  )
  select count(*) into v_del from del;

  return jsonb_build_object(
    'items', (select count(*) from public.project_items where project_id = p_project_id and origen = 'informe'),
    'eliminados', v_del);
end;
$$;
revoke all on function public.aplicar_informe_site(uuid, jsonb) from public, anon;
grant execute on function public.aplicar_informe_site(uuid, jsonb) to authenticated;

-- ── 8. Permisos de las vistas nuevas ──────────────────────────────────────────────────────────────
revoke all on public.v_items_avance, public.v_project_informe from public, anon, authenticated;
grant select on public.v_items_avance, public.v_project_informe to authenticated;
