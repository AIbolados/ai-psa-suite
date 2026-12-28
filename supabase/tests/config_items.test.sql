-- Pruebas de configuración editable, catálogos, ítems (insumos/materiales) y vista de costos.
-- Todo ocurre dentro de un DO que termina en RAISE EXCEPTION => se revierte siempre.
-- Resultado: leer el mensaje "TEST_RESULT: ..." (OK o lista de fallos).
do $$
declare
  v_fallos text := '';
  v_c uuid; v_p uuid; v_p2 uuid; v_got text; v_n bigint; v_i uuid;
begin
  insert into public.clients (nombre) values ('Cliente Items') returning id into v_c;

  -- ── Configuración: valores por defecto vienen de app_settings
  insert into public.projects (anio, client_id, nombre, valor_neto) values (2026, v_c, 'base', 1000000) returning id into v_p;
  if (select plazo_oc_dias from public.projects where id = v_p) <> 60 then
    v_fallos := v_fallos || E'\n  [config] plazo por defecto distinto de 60';
  end if;
  update public.app_settings set value = '30'::jsonb where key = 'plazo_oc_dias';
  insert into public.projects (anio, client_id, nombre) values (2026, v_c, 'plazo nuevo') returning id into v_p2;
  if (select plazo_oc_dias from public.projects where id = v_p2) <> 30 then
    v_fallos := v_fallos || E'\n  [config] el plazo nuevo no se tomó de app_settings';
  end if;
  if (select plazo_oc_dias from public.projects where id = v_p) <> 60 then
    v_fallos := v_fallos || E'\n  [config] el cambio de configuración alteró un proyecto existente';
  end if;

  update public.app_settings set value = '"XY"'::jsonb where key = 'codigo_prefijo';
  insert into public.projects (anio, client_id, nombre) values (2026, v_c, 'prefijo') returning codigo into v_got;
  if v_got !~ '^XY-2026-[0-9]{3}$' then v_fallos := v_fallos || format(E'\n  [config] prefijo no aplicado: %s', v_got); end if;

  -- IVA constante 19 %
  if (select iva from public.projects where id = v_p) <> 190000 or (select valor_total from public.projects where id = v_p) <> 1190000 then
    v_fallos := v_fallos || E'\n  [iva] 1.000.000 neto debe dar IVA 190.000 y total 1.190.000';
  end if;

  -- Validaciones de configuración
  begin update public.app_settings set value = '0'::jsonb where key = 'plazo_oc_dias';
    v_fallos := v_fallos || E'\n  [config] aceptó plazo 0'; exception when raise_exception then null; end;
  begin update public.app_settings set value = '"Marte/Base"'::jsonb where key = 'timezone';
    v_fallos := v_fallos || E'\n  [config] aceptó zona horaria inválida'; exception when raise_exception then null; end;
  begin update public.app_settings set value = '"xy"'::jsonb where key = 'codigo_prefijo';
    v_fallos := v_fallos || E'\n  [config] aceptó prefijo en minúsculas'; exception when raise_exception then null; end;
  begin insert into public.app_settings (key, value) values ('clave_rara', '1'::jsonb);
    v_fallos := v_fallos || E'\n  [config] aceptó una clave desconocida'; exception when raise_exception then null; end;
  begin update public.app_settings set key = 'otra' where key = 'moneda';
    v_fallos := v_fallos || E'\n  [config] permitió renombrar una clave'; exception when raise_exception then null; end;

  -- ── Catálogos: FKs hacia listados editables
  begin insert into public.projects (anio, client_id, nombre, tipo_servicio) values (2026, v_c, 'x', 'inexistente');
    v_fallos := v_fallos || E'\n  [catalogo] aceptó tipo_servicio inexistente'; exception when foreign_key_violation then null; end;
  insert into public.service_types (code, label) values ('domotica', 'Domótica');
  insert into public.projects (anio, client_id, nombre, tipo_servicio) values (2026, v_c, 'dom', 'domotica');
  if not exists (select 1 from public.status_catalog where grupo = 'estado_general' and codigo = 'pagado' and etiqueta = 'Pagado') then
    v_fallos := v_fallos || E'\n  [catalogo] falta la etiqueta del estado pagado';
  end if;
  -- Todos los estados que produce la vista tienen etiqueta
  if exists (
    select 1 from (values ('pagado'),('facturado_por_cobrar'),('rechazado'),('suspendido'),('listo_para_facturar'),
                          ('falta_probe'),('en_ejecucion'),('ejecucion_pendiente'),('completar_documentacion')) s(c)
    where not exists (select 1 from public.status_catalog where grupo = 'estado_general' and codigo = s.c)
  ) then v_fallos := v_fallos || E'\n  [catalogo] hay estados generales sin etiqueta'; end if;

  -- ── Ítems: valor = round(cantidad × costo unitario)
  insert into public.project_items (project_id, categoria, descripcion, unidad, cantidad, costo_unitario)
  values (v_p, 'material', 'Cable UTP Cat6', 'm', 2.5, 1234.56) returning id into v_i;           -- 3086.4 -> 3086
  insert into public.project_items (project_id, categoria, descripcion, unidad, cantidad, costo_unitario)
  values (v_p, 'insumo', 'Conectores RJ45', 'un', 10, 350);                                          -- 3500
  insert into public.project_items (project_id, categoria, descripcion, unidad, cantidad, costo_unitario)
  values (v_p, 'insumo', 'Medio peso', 'un', 1, 0.5);                                                -- 0.5 -> 1

  if (select valor from public.project_items where id = v_i) <> 3086 then v_fallos := v_fallos || E'\n  [items] valor 2,5 × 1234,56 debe ser 3086'; end if;
  select costo_total into v_n from public.v_project_costs where project_id = v_p;
  if v_n <> 3086 + 3500 + 1 then v_fallos := v_fallos || format(E'\n  [costos] costo_total esperado 6587, obtenido %s', v_n); end if;
  if (select utilidad_estimada from public.v_project_costs where project_id = v_p) <> 1000000 - 6587 then
    v_fallos := v_fallos || E'\n  [costos] utilidad_estimada incorrecta';
  end if;
  if (select margen_pct from public.v_project_costs where project_id = v_p) <> 99.3 then
    v_fallos := v_fallos || format(E'\n  [costos] margen esperado 99.3, obtenido %s', (select margen_pct from public.v_project_costs where project_id = v_p));
  end if;
  if (select items from public.v_project_costs where project_id = v_p) <> 3 then v_fallos := v_fallos || E'\n  [costos] cantidad de ítems distinta de 3'; end if;
  -- proyecto sin neto: utilidad y margen nulos, costo 0
  select count(*) into v_n from public.v_project_costs where project_id = v_p2 and utilidad_estimada is null and margen_pct is null and costo_total = 0;
  if v_n <> 1 then v_fallos := v_fallos || E'\n  [costos] proyecto sin neto debe tener utilidad nula'; end if;

  -- Restricciones de ítems
  begin insert into public.project_items (project_id, descripcion, cantidad, costo_unitario) values (v_p, 'cero', 0, 10);
    v_fallos := v_fallos || E'\n  [items] aceptó cantidad 0'; exception when check_violation then null; end;
  begin insert into public.project_items (project_id, descripcion, cantidad, costo_unitario) values (v_p, 'neg', 1, -5);
    v_fallos := v_fallos || E'\n  [items] aceptó costo negativo'; exception when check_violation then null; end;
  begin insert into public.project_items (project_id, descripcion, unidad, cantidad, costo_unitario) values (v_p, 'u', 'parsec', 1, 1);
    v_fallos := v_fallos || E'\n  [items] aceptó unidad inexistente'; exception when foreign_key_violation then null; end;
  begin insert into public.project_items (project_id, descripcion, cantidad, costo_unitario) values (v_p, '   ', 1, 1);
    v_fallos := v_fallos || E'\n  [items] aceptó descripción vacía'; exception when check_violation then null; end;
  begin insert into public.project_items (project_id, descripcion, cantidad, costo_unitario) values (v_p, 'enorme', 100000000, 100000000);
    v_fallos := v_fallos || E'\n  [items] aceptó un valor desproporcionado'; exception when check_violation or numeric_value_out_of_range then null; end;

  -- Bitácora de ítems
  if (select count(*) from public.project_events where project_id = v_p and tipo = 'item' and detalle ->> 'accion' = 'agregado') <> 3 then
    v_fallos := v_fallos || E'\n  [bitacora] faltan eventos de ítems agregados';
  end if;
  update public.project_items set cantidad = 4 where id = v_i;
  delete from public.project_items where id = v_i;
  if (select count(*) from public.project_events where project_id = v_p and tipo = 'item' and detalle ->> 'accion' in ('editado','eliminado')) <> 2 then
    v_fallos := v_fallos || E'\n  [bitacora] faltan eventos de ítem editado/eliminado';
  end if;

  -- Eliminar un proyecto con ítems (cascade) no debe fallar por la bitácora
  begin
    delete from public.projects where id = v_p;
  exception when others then
    v_fallos := v_fallos || format(E'\n  [cascade] falló eliminar proyecto con ítems: %s', sqlerrm);
  end;

  raise exception 'TEST_RESULT: %', case when v_fallos = '' then 'OK (todos los casos pasan)' else 'FALLOS:' || v_fallos end;
end $$;
