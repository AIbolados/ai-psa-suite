import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const WRITE_ROLES = ["admin", "operaciones", "administracion"] as const;

/**
 * Sesión + perfil del usuario actual (una consulta por request).
 * Redirige al login si no hay sesión o si el perfil está desactivado.
 * `canWrite` / `isAdmin` solo ajustan la UI: la garantía real es la RLS.
 */
export const getSessionProfile = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, nombre, role, activo")
    .eq("id", user.id)
    .single();

  // Un Server Component no puede borrar cookies: el cierre de sesión lo hace el route handler.
  if (!profile?.activo) redirect("/auth/salir");

  return {
    supabase,
    profile,
    canWrite: (WRITE_ROLES as readonly string[]).includes(profile.role),
    isAdmin: profile.role === "admin",
  };
});
