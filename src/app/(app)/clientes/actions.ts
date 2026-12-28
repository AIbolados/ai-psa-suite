"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSessionProfile } from "@/lib/auth";
import { mensajeError } from "@/lib/parse";
import { clienteSchema } from "@/lib/schemas/cliente";
import type { ActionState } from "@/lib/action-state";

export async function crearCliente(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, canWrite } = await getSessionProfile();
  if (!canWrite) return { error: "No tienes permiso para esta acción." };

  const parsed = clienteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };

  const { data, error } = await supabase.from("clients").insert(parsed.data).select("id").single();
  if (error) return { error: error.code === "23505" ? "Ya existe un cliente con ese nombre." : mensajeError(error.code) };

  revalidatePath("/clientes");
  redirect(`/clientes/${data.id}`);
}
