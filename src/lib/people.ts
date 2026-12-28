import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Persona = { id: string; nombre: string };

/** Usuarios activos (responsables y traspasos). Una consulta por request. */
export const getResponsables = cache(async (): Promise<Persona[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("id, nombre, email").eq("activo", true).order("nombre");
  if (error) throw new Error("No se pudieron cargar los usuarios.");
  return (data ?? []).map((p) => ({ id: p.id, nombre: p.nombre?.trim() || p.email }));
});
