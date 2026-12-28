-- Pruebas de etapas y avance: cálculo por etapa/proyecto, "Sin etapa", restricciones y bitácora.
-- Todo dentro de un DO que termina en RAISE EXCEPTION => se revierte. Leer "TEST_RESULT: ...".
do $$
declare
  v_fallos text := '';
  v_c uuid; v_p uuid; v_p2 uuid; v_f1 uuid; v_f2 uuid; v_f3 uuid; v_i1 uuid; v_i2 uuid; v_i3 uuid;
  r record;
begin
  insert into public.clients (nombre) values ('Cliente Fases') returning id into v_c;
  insert into public.projects (anio, client_id, nombre) values (2026, v_c, 'P fases') returning id into v_p;
  insert into public.projects (anio, client_id, nombre) values (2026, v_c, 'P otro') returning id into v_p2;

  insert into public.project_phases (project_id, nombre, orden) values (v_p, 'Canalizaciones', 2) returning id into v_f1;
  insert into public.project_phases (project_id, nombre, orden) values (v_p, 'Rack', 1) returning id into v_f2;
  insert into public.project_phases (project_id, nombre, orden) values (v_p, 'Vacía', 3) returning id into v_f3;
  insert into public.project_phases (project_id, nombre, orden) values (v_p2, 'Canalizaciones', 1);  -- mismo nombre en otro proyecto: ok

  insert into public.project_items (project_id, phase_id, descripcion, cantidad, costo_unitario) values (v_p, v_f1, 'Ducto', 10, 100) returning id into v_i1;
  insert into public.project_items (project_id, phase_id, descripcion, cantidad, costo_unitario) values (v_p, v_f1, 'Cámara', 2, 500) returning id into v_i2;
  insert into public.project_items (project_id, phase_id, descripcion, cantidad, costo_unitario) values (v_p, v_f2, 'Rack 42U', 1, 900) returning id into v_i3;
  insert into public.project_items (project_id, descripcion, cantidad, costo_unitario) values (v_p, 'Suelto', 1, 1);

  -- 1) Todo parte en 0
  select * into r from public.v_project_progress where project_id = v_p;
  if r.avance_pct <> 0 or r.items <> 4 or r.etapas <> 3 then
    v_fallos := v_fallos || format(E'\n  [inicio] esperado 0 %%/4 ítems/3 etapas (con "Sin etapa"), obtenido %s/%s/%s', r.avance_pct, r.items, r.etapas);
  end if;

  -- 2) Avance: Canalizaciones 50 % y 100 % => 75; Rack 20 => 20; Sin etapa 0; proyecto = (75+20+0)/3
  update public.project_items set avance_pct = 50 where id = v_i1;
  update public.project_items set avance_pct = 100 where id = v_i2;
  update public.project_items set avance_pct = 20 where id = v_i3;
  select avance_pct into r from public.v_phase_progress where phase_id = v_f1;
  if r.avance_pct <> 75 then v_fallos := v_fallos || format(E'\n  [etapa] Canalizaciones esperado 75, obtenido %s', r.avance_pct); end if;
  select * into r from public.v_phase_progress where phase_id = v_f3;
  if r.avance_pct <> 0 or r.items <> 0 then v_fallos := v_fallos || E'\n  [etapa] etapa vacía debía ser 0 con 0 ítems'; end if;
  select * into r from public.v_phase_progress where project_id = v_p and phase_id is null;
  if r.nombre <> 'Sin etapa' or r.items <> 1 then v_fallos := v_fallos || E'\n  [sin etapa] fila virtual incorrecta'; end if;
  select * into r from public.v_project_progress where project_id = v_p;
  if r.avance_pct <> 31.7 or r.etapas <> 3 then
    v_fallos := v_fallos || format(E'\n  [proyecto] esperado 31.7 (etapas con ítems), obtenido %s con %s etapas', r.avance_pct, r.etapas);
  end if;

  -- 3) Mover el ítem suelto a una etapa quita la fila virtual; la etapa vacía sigue sin contar
  update public.project_items set phase_id = v_f2, avance_pct = 100 where project_id = v_p and descripcion = 'Suelto';
  select * into r from public.v_project_progress where project_id = v_p;
  if r.etapas <> 2 or r.avance_pct <> 67.5 then   -- (75 + (20+100)/2) / 2
    v_fallos := v_fallos || format(E'\n  [mover] esperado 67.5 con 2 etapas, obtenido %s con %s', r.avance_pct, r.etapas);
  end if;
  if exists (select 1 from public.v_phase_progress where project_id = v_p and phase_id is null) then
    v_fallos := v_fallos || E'\n  [mover] seguía apareciendo "Sin etapa"';
  end if;

  -- 4) Proyecto sin ítems: 0 %
  select * into r from public.v_project_progress where project_id = v_p2;
  if r.avance_pct <> 0 or r.etapas <> 0 or r.items <> 0 then v_fallos := v_fallos || E'\n  [vacío] proyecto sin ítems debía dar 0'; end if;

  -- 5) Restricciones
  begin update public.project_items set avance_pct = 101 where id = v_i1; v_fallos := v_fallos || E'\n  [check] aceptó avance 101';
  exception when check_violation then null; end;
  begin update public.project_items set avance_pct = -1 where id = v_i1; v_fallos := v_fallos || E'\n  [check] aceptó avance -1';
  exception when check_violation then null; end;
  begin insert into public.project_phases (project_id, nombre) values (v_p, ' canalizaciones '); v_fallos := v_fallos || E'\n  [único] aceptó nombre repetido (mayúsculas/espacios)';
  exception when unique_violation then null; end;
  begin insert into public.project_phases (project_id, nombre) values (v_p, '   '); v_fallos := v_fallos || E'\n  [check] aceptó nombre vacío';
  exception when check_violation then null; end;
  begin
    insert into public.project_items (project_id, phase_id, descripcion, cantidad, costo_unitario)
    select v_p2, v_f1, 'Cruzado', 1, 1;
    v_fallos := v_fallos || E'\n  [fk] aceptó ítem con etapa de otro proyecto';
  exception when foreign_key_violation then null; end;
  begin delete from public.project_phases where id = v_f1; v_fallos := v_fallos || E'\n  [fk] borró una etapa con ítems';
  exception when foreign_key_violation then null; end;
  delete from public.project_phases where id = v_f3;   -- vacía: se puede borrar
  if exists (select 1 from public.project_phases where id = v_f3) then v_fallos := v_fallos || E'\n  [borrar] no borró la etapa vacía'; end if;

  -- 6) Bitácora: el cambio de avance registra valor nuevo y anterior
  update public.project_items set avance_pct = 60 where id = v_i1;
  select detalle into r from public.project_events
   where project_id = v_p and tipo = 'item' order by id desc limit 1;
  if (r.detalle->>'avance_pct')::int <> 60 or (r.detalle->>'avance_anterior')::int <> 50 then
    v_fallos := v_fallos || format(E'\n  [bitácora] detalle inesperado: %s', r.detalle);
  end if;

  -- 7) Borrar el proyecto elimina sus etapas
  delete from public.projects where id = v_p;
  if exists (select 1 from public.project_phases where project_id = v_p) then v_fallos := v_fallos || E'\n  [cascade] quedaron etapas huérfanas'; end if;

  raise exception 'TEST_RESULT: %', case when v_fallos = '' then 'OK' else 'FALLOS:' || v_fallos end;
end $$;
