-- AI PSA Suite — convención de rutas del bucket project-documents
-- Ruta obligatoria: <project_id>/<archivo>  (project_id = uuid en minúsculas de un proyecto no eliminado,
-- archivo = un solo segmento, sin subcarpetas). documents.storage_path debe cumplir la misma regla.

create function private.is_valid_document_path(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
    then exists (
      select 1 from public.projects p
      where p.id = split_part(p_name, '/', 1)::uuid and p.deleted_at is null
    )
    else false
  end;
$$;
revoke all on function private.is_valid_document_path(text) from public, anon;
grant execute on function private.is_valid_document_path(text) to authenticated;

drop policy project_documents_insert on storage.objects;
create policy project_documents_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'project-documents'
    and (select private.can_write())
    and (select private.is_valid_document_path(name))
  );

-- El registro en documents debe apuntar a una ruta dentro de la carpeta de su propio proyecto.
alter table public.documents
  add constraint documents_path_del_proyecto
  check (storage_path ~ ('^' || project_id::text || '/[^/]+$'));
