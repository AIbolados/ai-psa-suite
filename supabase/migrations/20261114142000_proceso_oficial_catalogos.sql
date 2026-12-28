-- AI PSA Suite — alineación de catálogos al Proceso General Oficial v2.0
-- Estandariza el nombre oficial PROBE y agrega los tipos documentales validados en Clientes.zip.
-- Migración aditiva e idempotente; no altera v_projects ni rompe la conciliación histórica.

insert into public.document_types (code, label, orden, activo) values
  ('probe',          'PROBE (Recepción Conforme)', 4,  true),
  ('informe_tecnico','Informe técnico',            5,  true),
  ('informe_avance', 'Informe de avance',          6,  true),
  ('eepp',           'Estado de Pago (EEPP)',      7,  true),
  ('control_cambio', 'Control de Cambio',          8,  true),
  ('ehs',            'Habilitación EHS / Personal',9,  true),
  ('certificacion',  'Certificación Técnica',      10, true),
  ('guia_despacho',  'Guía de Despacho',           11, true),
  ('factura',        'Factura',                    12, true)
on conflict (code) do update
  set label = excluded.label,
      orden = excluded.orden,
      activo = true;

update public.status_catalog
   set etiqueta = 'Falta PROBE'
 where grupo = 'estado_general'
   and codigo = 'falta_probe';
