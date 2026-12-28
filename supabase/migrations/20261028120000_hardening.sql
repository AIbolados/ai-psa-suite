-- AI PSA Suite — endurecimiento tras la auditoría de seguridad (2026-10-28)
-- 1. Privilegios por defecto: los objetos futuros de public no quedan abiertos a anon.
-- 2. rls_auto_enable(): helper de Supabase, no ejecutable por roles de la API.
-- 3. Impedir que el sistema quede sin ningún admin activo.

-- ═══════════════════════════════════════════════════════════════
-- 1. Privilegios por defecto (objetos futuros creados por este rol)
-- ═══════════════════════════════════════════════════════════════
alter default privileges in schema public revoke all on tables    from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;

revoke all on all sequences in schema public from anon;

-- ═══════════════════════════════════════════════════════════════
-- 2. rls_auto_enable(): solo existe en Supabase (event trigger gestionado por la plataforma)
-- ═══════════════════════════════════════════════════════════════
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

-- ═══════════════════════════════════════════════════════════════
-- 3. Siempre debe quedar al menos un admin activo
-- ═══════════════════════════════════════════════════════════════
create function private.keep_one_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.activo and (new.role <> 'admin' or not new.activo) then
    -- bloquea a los demás admins para que dos cambios simultáneos no se salten la regla
    perform 1 from public.profiles
      where role = 'admin' and activo and id <> old.id
      for update;
    if not found then
      raise exception 'Debe existir al menos un administrador activo'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.keep_one_admin() from public, anon, authenticated;

create trigger trg_profiles_keep_admin before update of role, activo on public.profiles
  for each row execute function private.keep_one_admin();
