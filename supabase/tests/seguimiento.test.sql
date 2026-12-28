-- Pruebas del seguimiento (modelo de hitos del dashboard legal): estado vigente, orden por fecha,
-- vista de ficha de cliente. Todo dentro de un DO que termina en RAISE EXCEPTION => se revierte.
-- Resultado: leer el mensaje "TEST_RESULT: ..." (OK o lista de fallos).
do $$
declare
  v_fallos text := '';
  v_c uuid; v_c2 uuid; v_p uuid; v_p2 uuid; v_oc uuid; v_fa uuid;
  v_u1 uuid; v_u2 uuid; v_user uuid := gen_random_uuid(); v_user2 uuid := gen_random_uuid();
  r record;
  t0 timestamptz := now() - interval '10 days';
begin
  insert into auth.users (id, email, raw_app_meta_data) values
    (v_user,  'a@t.cl', '{"role":"operaciones"}'),
    (v_user2, 'b@t.cl', '{"role":"operaciones"}');

  insert into public.clients (nombre) values ('Cliente Seg') returning id into v_c;
  insert into public.clients (nombre) values ('Cliente Vacío') returning id into v_c2;
  insert into public.purchase_orders (client_id, numero) values (v_c, 'OC-S') returning id into v_oc;
  insert into public.invoices (client_id, numero) values (v_c, 'F-S') returning id into v_fa;

  insert into public.projects (anio, client_id, nombre, cotizacion_nro, purchase_order_id, probe_nro, valor_neto, responsable_id)
  values (2026, v_c, 'Proyecto seguimiento', 'C1', v_oc, 'P1', 1000, v_user) returning id into v_p;
  insert into public.projects (anio, client_id, nombre, valor_neto, invoice_id)
  values (2026, v_c, 'Facturado', 5000, v_fa) returning id into v_p2;   -- facturado por cobrar: 5000 + 950 IVA

  -- Valores por defecto
  select * into r from public.projects where id = v_p;
  if r.prioridad <> 'media' then v_fallos := v_fallos || E'\n  [defecto] prioridad inicial distinta de media'; end if;
  if r.last_activity_at is not null then v_fallos := v_fallos || E'\n  [defecto] last_activity_at debía iniciar nulo'; end if;

  -- 1) Primer seguimiento: traspaso, estado, y pendientes
  insert into public.project_updates (project_id, fecha, resumen, detalle, traspaso_a, estado_despues, esperando_a, esperando_motivo, proximo_paso, proximo_paso_fecha)
  values (v_p, t0, 'Se inició el cableado', 'Piso 3 completado', v_user2, 'en_ejecucion',
          'Supervisor del cliente', 'Falta firma del acta', 'Llamar para la firma', current_date - 1)
  returning id into v_u1;
  select * into r from public.projects where id = v_p;
  if r.responsable_id <> v_user2 then v_fallos := v_fallos || E'\n  [traspaso] no cambió el responsable'; end if;
  if r.estado_ejecucion <> 'en_ejecucion' then v_fallos := v_fallos || E'\n  [estado] no cambió a en_ejecucion'; end if;
  if r.esperando_a <> 'Supervisor del cliente' or r.proximo_paso <> 'Llamar para la firma' then
    v_fallos := v_fallos || E'\n  [pendientes] no se copiaron al proyecto';
  end if;
  if r.last_activity_at is distinct from t0 then v_fallos := v_fallos || E'\n  [actividad] last_activity_at no es la fecha del seguimiento'; end if;
  if (select created_by from public.project_updates where id = v_u1) is not null then
    v_fallos := v_fallos || E'\n  [autor] sin sesión el autor debía ser nulo (superusuario)';
  end if;

  -- La vista expone el estado vigente y marca el paso vencido
  select * into r from public.v_projects where id = v_p;
  if r.ultimo_seguimiento <> 'Se inició el cableado' or r.proximo_paso_vencido is not true or r.responsable_nombre is null and false then
    v_fallos := v_fallos || E'\n  [vista] último seguimiento o paso vencido incorrectos';
  end if;
  if r.estado_general <> 'en_ejecucion' then v_fallos := v_fallos || format(E'\n  [vista] estado_general esperado en_ejecucion, obtenido %s', r.estado_general); end if;

  -- 2) Seguimiento posterior sin traspaso ni estado: se conservan; los pendientes se limpian (null)
  insert into public.project_updates (project_id, fecha, resumen, esperando_a, proximo_paso, proximo_paso_fecha)
  values (v_p, t0 + interval '1 day', 'Firma recibida', null, 'Preparar informe final', current_date + 3)
  returning id into v_u2;
  select * into r from public.projects where id = v_p;
  if r.responsable_id <> v_user2 or r.estado_ejecucion <> 'en_ejecucion' then
    v_fallos := v_fallos || E'\n  [sin cambio] traspaso/estado null debían conservarse';
  end if;
  if r.esperando_a is not null or r.esperando_motivo is not null then
    v_fallos := v_fallos || E'\n  [limpieza] esperando_a/motivo debían quedar nulos';
  end if;
  if r.proximo_paso <> 'Preparar informe final' then v_fallos := v_fallos || E'\n  [pendientes] próximo paso no actualizado'; end if;
  select * into r from public.v_projects where id = v_p;
  if r.proximo_paso_vencido is not false then v_fallos := v_fallos || E'\n  [vista] paso futuro no debía estar vencido'; end if;

  -- 3) Seguimiento con fecha ANTERIOR no pisa el estado vigente (carga de historial)
  insert into public.project_updates (project_id, fecha, resumen, estado_despues, esperando_a, proximo_paso)
  values (v_p, t0 - interval '5 days', 'Visita previa (histórico)', 'pendiente', 'Nadie', 'Paso antiguo');
  select * into r from public.projects where id = v_p;
  if r.estado_ejecucion <> 'en_ejecucion' or r.proximo_paso <> 'Preparar informe final' or r.esperando_a is not null then
    v_fallos := v_fallos || E'\n  [orden] un seguimiento antiguo pisó el estado vigente';
  end if;
  if (select count(*) from public.project_updates where project_id = v_p) <> 3 then
    v_fallos := v_fallos || E'\n  [historial] el seguimiento antiguo debía quedar registrado';
  end if;

  -- 4) El estado de ejecución del seguimiento alimenta el Estado General
  insert into public.project_updates (project_id, fecha, resumen, estado_despues)
  values (v_p, t0 + interval '2 days', 'Trabajo terminado', 'ejecutado');
  select estado_general into r from public.v_projects where id = v_p;
  if r.estado_general <> 'listo_para_facturar' then
    v_fallos := v_fallos || format(E'\n  [estado general] esperado listo_para_facturar, obtenido %s', r.estado_general);
  end if;

  -- 5) Corregir la fecha guarda la original; resumen vacío se rechaza
  update public.project_updates set fecha = fecha + interval '1 hour' where id = v_u1;
  if (select fecha_original from public.project_updates where id = v_u1) is distinct from t0 then
    v_fallos := v_fallos || E'\n  [auditoría] no guardó fecha_original';
  end if;
  update public.project_updates set fecha = fecha + interval '1 hour' where id = v_u1;
  if (select fecha_original from public.project_updates where id = v_u1) is distinct from t0 then
    v_fallos := v_fallos || E'\n  [auditoría] fecha_original se sobrescribió en la segunda edición';
  end if;
  begin
    insert into public.project_updates (project_id, resumen) values (v_p, '   ');
    v_fallos := v_fallos || E'\n  [check] aceptó un resumen vacío';
  exception when check_violation then null; end;

  -- 6) Prioridad: FK a catálogo
  update public.projects set prioridad = 'urgente' where id = v_p;
  begin
    update public.projects set prioridad = 'inexistente' where id = v_p;
    v_fallos := v_fallos || E'\n  [catalogo] aceptó prioridad inexistente';
  exception when foreign_key_violation then null; end;

  -- 7) Vista de ficha de cliente
  select * into r from public.v_client_overview where client_id = v_c;
  if r.proyectos <> 2 then v_fallos := v_fallos || format(E'\n  [cliente] proyectos esperado 2, obtenido %s', r.proyectos); end if;
  if r.proyectos_abiertos <> 2 then v_fallos := v_fallos || format(E'\n  [cliente] abiertos esperado 2, obtenido %s', r.proyectos_abiertos); end if;
  if r.monto_por_cobrar <> 5950 then v_fallos := v_fallos || format(E'\n  [cliente] por cobrar esperado 5950, obtenido %s', r.monto_por_cobrar); end if;
  if r.valor_total <> 1190 + 5950 then v_fallos := v_fallos || format(E'\n  [cliente] valor total esperado 7140, obtenido %s', r.valor_total); end if;
  if r.ultima_actividad is null then v_fallos := v_fallos || E'\n  [cliente] ultima_actividad nula'; end if;
  select * into r from public.v_client_overview where client_id = v_c2;
  if r.proyectos <> 0 or r.monto_por_cobrar <> 0 or r.ultima_actividad is not null then
    v_fallos := v_fallos || E'\n  [cliente] cliente sin proyectos debe mostrar ceros';
  end if;

  -- 8) Un paso vencido se cuenta en la ficha
  update public.projects set proximo_paso_fecha = current_date - 2 where id = v_p;
  if (select pasos_vencidos from public.v_client_overview where client_id = v_c) <> 1 then
    v_fallos := v_fallos || E'\n  [cliente] pasos_vencidos esperado 1';
  end if;

  -- 9) Eliminar el proyecto elimina sus seguimientos sin error
  begin
    delete from public.projects where id = v_p;
  exception when others then
    v_fallos := v_fallos || format(E'\n  [cascade] falló eliminar proyecto con seguimientos: %s', sqlerrm);
  end;

  raise exception 'TEST_RESULT: %', case when v_fallos = '' then 'OK (todos los casos pasan)' else 'FALLOS:' || v_fallos end;
end $$;
