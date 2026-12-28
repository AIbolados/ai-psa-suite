"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSessionProfile } from "@/lib/auth";
import { mensajeError } from "@/lib/parse";
import { proyectoNuevoSchema } from "@/lib/schemas/proyecto";
import type { TablesInsert } from "@/lib/database.types";
import type { ActionState } from "@/lib/action-state";

export async function crearProyecto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, canWrite, profile } = await getSessionProfile();
  if (!canWrite) return { error: "No tienes permiso para esta acción." };

  const parsed = proyectoNuevoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };

  // codigo, anio y plazo_oc_dias los completan los triggers de la base (PREFIJO-AAAA-NNN, año actual, plazo configurado).
  const fila = { ...parsed.data, created_by: profile.id } as unknown as TablesInsert<"projects">;
  const { data, error } = await supabase.from("projects").insert(fila).select("id").single();
  if (error) return { error: mensajeError(error.code) };

  revalidatePath("/proyectos");
  revalidatePath("/");
  redirect(`/proyectos/${data.id}`);
}
