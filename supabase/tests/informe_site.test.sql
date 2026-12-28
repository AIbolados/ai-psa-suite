-- Pruebas del informe del Site: carga idempotente, avance, costos del presupuesto intactos, informe y eliminación.
-- Todo dentro de un DO que termina en RAISE EXCEPTION => se revierte. Leer "TEST_RESULT: ...".
do $$
declare
  v_fallos text := '';
  v_c uuid; v_p uuid; r record; res jsonb; v_n integer;
  v_pay jsonb := $j${
    "actividades":[
      {"clave":"act:a","descripcion":"Bandeja","responsable":"Jonathan","horas":15,"costo_hora":24327,"avance_pct":100,
       "ini_prog":"2026-10-29","fin_prog":"2026-11-01","ini_real":"2026-10-29","fin_real":"2026-11-01"},
      {"clave":"act:b","descripcion":"Rack","responsable":"Jonathan","horas":2,"costo_hora":25327,"avance_pct":50,
       "ini_prog":"2026-10-29","fin_prog":"2026-10-30"}],
    "materiales":[
      {"clave":"mat:t","descripcion":"Tira 40x16","unidad":"tira","prevista":40,"recibida":65,"consumida":65,"devuelta":0,"costo_unitario":1900},
      {"clave":"mat:c","descripcion":"Cable","unidad":"caja","prevista":5,"recibida":5,"consumida":4,"devuelta":1,"costo_unitario":102500}],
    "gastos":[
      {"clave":"gas:1","descripcion":"Traslado","categoria":"transporte","fecha":"2026-10-29","previsto":180000,"real":150000},
      {"clave":"gas:2","descripcion":"Hotel","categoria":"alojamiento","fecha":"2026-10-29","previsto":225000,"real":225000,"comprobante":"F-1"}]
  }$j$::jsonb;
begin
  insert into public.clients (nombre) values ('Cliente Informe') returning id into v_c;
  insert into public.projects (anio, client_id, nombre, codigo_externo) values (2026, v_c, 'P informe', 'Tec_X') returning id into v_p;
  -- partida de presupuesto: 3 x 1000 = 3000, 0 %
  insert into public.project_items (project_id, descripcion, cantidad, costo_unitario) values (v_p, 'Presupuesto', 3, 1000);

  -- 1) Antes del informe: el presupuesto cuenta para avance (1 ítem) y costos
  select * into r from public.v_project_progress where project_id = v_p;
  if r.items <> 1 then v_fallos := v_fallos || E'\n  [pre] el presupuesto debía contar para el avance'; end if;

  -- 2) Aplicar
  res := public.aplicar_informe_site(v_p, v_pay);
  if (res ->> 'items')::int <> 6 or (res ->> 'eliminados')::int <> 0 then v_fallos := v_fallos || format(E'\n  [aplicar] respuesta inesperada %s', res); end if;

  -- 3) Costos del presupuesto no cambian (solo origen presupuesto)
  select * into r from public.v_project_costs where project_id = v_p;
  if r.costo_total <> 3000 or r.items <> 1 then v_fallos := v_fallos || format(E'\n  [costos] presupuesto debía seguir en 3000/1 ítem, obtenido %s/%s', r.costo_total, r.items); end if;

  -- 4) Avance: solo actividades (100 y 50 => 75); presupuesto, materiales y gastos no cuentan
  select * into r from public.v_project_progress where project_id = v_p;
  if r.avance_pct <> 75 or r.items <> 2 or r.etapas <> 1 then v_fallos := v_fallos || format(E'\n  [avance] esperado 75/2/1, obtenido %s/%s/%s', r.avance_pct, r.items, r.etapas); end if;

  -- 5) Informe: MO previsto 15*24327+2*25327=415.559 (real = previsto: sin horas reales);
  --    materiales previsto 40*1900+5*102500=588.500, real 65*1900+4*102500=533.500; gastos 405.000/375.000
  select * into r from public.v_project_informe where project_id = v_p;
  if r.previsto_mano_obra <> 415559 or r.real_mano_obra <> 415559 then v_fallos := v_fallos || format(E'\n  [mo] %s/%s', r.previsto_mano_obra, r.real_mano_obra); end if;
  if r.previsto_materiales <> 588500 or r.real_materiales <> 533500 then v_fallos := v_fallos || format(E'\n  [mat] %s/%s', r.previsto_materiales, r.real_materiales); end if;
  if r.previsto_gastos <> 405000 or r.real_gastos <> 375000 then v_fallos := v_fallos || format(E'\n  [gastos] %s/%s', r.previsto_gastos, r.real_gastos); end if;
  if r.costo_previsto <> 1409059 or r.costo_real <> 1324059 or r.desviacion <> -85000 then
    v_fallos := v_fallos || format(E'\n  [total] %s/%s/%s', r.costo_previsto, r.costo_real, r.desviacion); end if;
  if r.actividades <> 2 or r.actividades_terminadas <> 1 or r.mo_sin_horas_reales <> 2 or r.gastos_sin_comprobante <> 1 then
    v_fallos := v_fallos || format(E'\n  [alertas] %s/%s/%s/%s', r.actividades, r.actividades_terminadas, r.mo_sin_horas_reales, r.gastos_sin_comprobante); end if;
  if r.actividades_atrasadas <> 1 then v_fallos := v_fallos || format(E'\n  [atraso] act:b vence 2026-10-30 con 50 %%, esperado 1, obtenido %s', r.actividades_atrasadas); end if;

  -- 6) Idempotente: reaplicar no crea ni cambia nada (ni eventos)
  select count(*) into v_n from public.project_events where project_id = v_p;
  res := public.aplicar_informe_site(v_p, v_pay);
  if (select count(*) from public.project_items where project_id = v_p) <> 7 then v_fallos := v_fallos || E'\n  [idem] duplicó filas'; end if;
  if (select count(*) from public.project_events where project_id = v_p) <> v_n then v_fallos := v_fallos || E'\n  [idem] reaplicar generó eventos'; end if;

  -- 7) Actualización: avance y horas reales cambian; una fila desaparece del archivo
  v_pay := jsonb_set(v_pay, '{actividades,1,avance_pct}', '100');
  v_pay := jsonb_set(v_pay, '{actividades,1,horas_reales}', '3');
  v_pay := jsonb_set(v_pay, '{gastos}', (v_pay -> 'gastos') - 1);
  res := public.aplicar_informe_site(v_p, v_pay);
  if (res ->> 'eliminados')::int <> 1 or (res ->> 'items')::int <> 5 then v_fallos := v_fallos || format(E'\n  [update] respuesta %s', res); end if;
  select * into r from public.v_project_progress where project_id = v_p;
  if r.avance_pct <> 100 then v_fallos := v_fallos || format(E'\n  [update] avance esperado 100, obtenido %s', r.avance_pct); end if;
  select * into r from public.v_project_informe where project_id = v_p;
  if r.real_mano_obra <> 15*24327 + 3*25327 or r.mo_sin_horas_reales <> 1 or r.actividades_atrasadas <> 0 then
    v_fallos := v_fallos || format(E'\n  [update] MO real %s, sin horas %s, atrasadas %s', r.real_mano_obra, r.mo_sin_horas_reales, r.actividades_atrasadas); end if;

  -- 8) Validaciones de datos y proyecto
  begin perform public.aplicar_informe_site(gen_random_uuid(), '{}'::jsonb); v_fallos := v_fallos || E'\n  [proy] aceptó proyecto inexistente';
  exception when sqlstate 'P0002' then null; end;
  begin perform public.aplicar_informe_site(v_p, '{"actividades":[{"clave":"x","descripcion":"Z","horas":0,"costo_hora":1,"avance_pct":0}]}'::jsonb);
    v_fallos := v_fallos || E'\n  [check] aceptó 0 horas';
  exception when check_violation then null; end;
  begin insert into public.projects (anio, client_id, nombre, codigo_externo) values (2026, v_c, 'otro', ' TEC_x ');
    v_fallos := v_fallos || E'\n  [único] aceptó codigo_externo repetido (mayúsculas/espacios)';
  exception when unique_violation then null; end;

  if v_fallos = '' then raise exception 'TEST_RESULT: OK';
  else raise exception 'TEST_RESULT: FALLOS%', v_fallos; end if;
end $$;
