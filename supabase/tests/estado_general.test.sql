-- Prueba de la vista v_projects (Estado General) con la tabla de verdad de la planilla.
-- Todo ocurre dentro de un DO que termina en RAISE EXCEPTION => se revierte siempre.
-- Resultado: leer el mensaje "TEST_RESULT: ..." (OK o lista de fallos).
do $$
declare
  v_fallos text := '';
  v_c  uuid; v_c2 uuid;
  v_oc uuid; v_oc_otro uuid;
  v_fa_pend uuid; v_fa_pag uuid;
  v_id uuid;
  v_got text;
begin
  insert into public.clients (nombre) values ('Cliente Test') returning id into v_c;
  insert into public.clients (nombre) values ('Otro Cliente') returning id into v_c2;
  insert into public.purchase_orders (client_id, numero) values (v_c, 'OC-1') returning id into v_oc;
  insert into public.purchase_orders (client_id, numero) values (v_c2, 'OC-X') returning id into v_oc_otro;
  insert into public.invoices (client_id, numero, estado_pago) values (v_c, 'F-1', 'pendiente') returning id into v_fa_pend;
  insert into public.invoices (client_id, numero, estado_pago, fecha_pago) values (v_c, 'F-2', 'pagado', current_date) returning id into v_fa_pag;

  -- Genera una fila por caso y compara estado_general
  create temp table _casos (n text, cot text, cot_fecha date, oc uuid, probe text, ejec public.estado_ejecucion, fa uuid, esperado text) on commit drop;
  insert into _casos values
    ('pagado',                 'C1', null,                    v_oc, 'P1', 'ejecutado',   v_fa_pag,  'pagado'),
    ('facturado por cobrar',   'C1', null,                    v_oc, 'P1', 'ejecutado',   v_fa_pend, 'facturado_por_cobrar'),
    ('facturado sin oc',       'C1', null,                    null, null, 'pendiente',   v_fa_pend, 'facturado_por_cobrar'),
    ('rechazado por plazo',    'C1', current_date - 61,       null, null, 'pendiente',   null,      'rechazado'),
    ('dentro del plazo',       'C1', current_date - 10,       null, null, 'ejecutado',   null,      'completar_documentacion'),
    ('plazo exacto = rechazo', 'C1', current_date - 60,       null, null, 'pendiente',   null,      'rechazado'),
    ('suspendido',             'C1', null,                    v_oc, 'P1', 'suspendido',  null,      'suspendido'),
    ('listo para facturar',    'C1', null,                    v_oc, 'P1', 'ejecutado',   null,      'listo_para_facturar'),
    ('listo con ejecucion N/A','C1', null,                    v_oc, 'P1', 'na',          null,      'listo_para_facturar'),
    ('falta probe',            'C1', null,                    v_oc, null, 'ejecutado',   null,      'falta_probe'),
    ('en ejecucion',           'C1', null,                    v_oc, null, 'en_ejecucion',null,      'en_ejecucion'),
    ('ejecucion pendiente',    'C1', null,                    v_oc, null, 'pendiente',   null,      'ejecucion_pendiente'),
    ('sin cotizacion',         null, null,                    v_oc, 'P1', 'ejecutado',   null,      'completar_documentacion'),
    ('sin oc ni fecha',        'C1', null,                    null, 'P1', 'ejecutado',   null,      'completar_documentacion');

  declare r record; v_seq int := 0;
  begin
    for r in select * from _casos loop
      v_seq := v_seq + 1;
      insert into public.projects (anio, client_id, nombre, cotizacion_nro, cotizacion_fecha, purchase_order_id, probe_nro, estado_ejecucion, invoice_id)
      values (2026, v_c, r.n, r.cot, r.cot_fecha, r.oc, r.probe, r.ejec, r.fa)
      returning id into v_id;
      select estado_general into v_got from public.v_projects where id = v_id;
      if v_got is distinct from r.esperado then
        v_fallos := v_fallos || format(E'\n  [%s] esperado=%s obtenido=%s', r.n, r.esperado, v_got);
      end if;
    end loop;
  end;

  -- Correlativo automático y formato
  select codigo into v_got from public.projects where nombre = 'pagado';
  if v_got !~ '^GT-2026-[0-9]{3}$' then v_fallos := v_fallos || format(E'\n  [codigo] formato inesperado: %s', v_got); end if;

  -- Códigos importados sincronizan el contador: el siguiente automático debe ser > máximo importado
  insert into public.projects (codigo, client_id, nombre) values ('GT-2025-050', v_c, 'importado');
  insert into public.projects (anio, client_id, nombre) values (2025, v_c, 'auto 2025') returning codigo into v_got;
  if v_got <> 'GT-2025-051' then v_fallos := v_fallos || format(E'\n  [contador] esperado GT-2025-051, obtenido %s', v_got); end if;

  -- IVA y total desde neto (redondeo planilla): 1121417 * 0.19 = 213069.23 -> 213069
  insert into public.projects (anio, client_id, nombre, valor_neto) values (2026, v_c, 'montos', 1121417) returning id into v_id;
  if (select iva from public.projects where id = v_id) <> 213069 or (select valor_total from public.projects where id = v_id) <> 1334486 then
    v_fallos := v_fallos || E'\n  [montos] IVA/total no coinciden con la planilla';
  end if;
  -- monto_manual conserva el total cargado
  insert into public.projects (anio, client_id, nombre, valor_neto, iva, valor_total, monto_manual)
  values (2025, v_c, 'manual', 7091623, 1347407, 8439030, true) returning id into v_id;
  if (select valor_total from public.projects where id = v_id) <> 8439030 then v_fallos := v_fallos || E'\n  [monto_manual] no respetó el total'; end if;

  -- Restricciones: OC de otro cliente, código mal formado, año incoherente
  begin
    insert into public.projects (anio, client_id, nombre, purchase_order_id) values (2026, v_c, 'oc ajena', v_oc_otro);
    v_fallos := v_fallos || E'\n  [fk] aceptó una OC de otro cliente';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.projects (codigo, client_id, nombre) values ('XX-1', v_c, 'mal');
    v_fallos := v_fallos || E'\n  [check] aceptó un código mal formado';
  exception when check_violation then null; end;
  begin
    insert into public.projects (codigo, anio, client_id, nombre) values ('GT-2024-001', 2026, v_c, 'incoherente');
    v_fallos := v_fallos || E'\n  [check] aceptó año distinto al del código';
  exception when check_violation then null; end;

  -- Bitácora: crear + cambiar estado genera eventos
  insert into public.projects (anio, client_id, nombre) values (2026, v_c, 'bitacora') returning id into v_id;
  update public.projects set estado_ejecucion = 'en_ejecucion' where id = v_id;
  if (select count(*) from public.project_events where project_id = v_id and tipo = 'creado') <> 1
     or (select count(*) from public.project_events where project_id = v_id and tipo = 'cambio'
           and detalle -> 'estado_ejecucion' ->> 'a' = 'en_ejecucion') <> 1 then
    v_fallos := v_fallos || E'\n  [bitacora] faltan eventos creado/cambio';
  end if;

  -- Papelera: un proyecto con deleted_at desaparece de la vista
  update public.projects set deleted_at = now() where id = v_id;
  if exists (select 1 from public.v_projects where id = v_id) then
    v_fallos := v_fallos || E'\n  [papelera] proyecto eliminado sigue en la vista';
  end if;

  raise exception 'TEST_RESULT: %', case when v_fallos = '' then 'OK (todos los casos pasan)' else 'FALLOS:' || v_fallos end;
end $$;
