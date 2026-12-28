"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { mensajeError } from "@/lib/parse";
import { uuid } from "@/lib/schemas/cliente";
import { leadSchema, mensajeSchema, moverEtapaSchema, notaSchema } from "@/lib/leads/schemas";
import { aplicarAnalisis } from "@/lib/leads/servicio";
import { siguienteEtapa } from "@/lib/leads/embudo";
import { getCatalogs } from "@/lib/catalogs";
import type { ActionState } from "@/lib/action-state";

const MSG_SIN_PERMISO = "No tienes permiso para esta acción.";
const SIN_PERMISO: ActionState = { error: MSG_SIN_PERMISO };
const primerError = (e: z.ZodError) => e.issues[0]?.message ?? "Datos inválidos.";

async function sesionEscritura() {
  const s = await getSessionProfile();
  return s.canWrite ? s : null;
}

function refrescar(leadId?: string) {
  revalidatePath("/leads");
  revalidatePath("/leads/bandeja");
  revalidatePath("/leads/analitica");
  revalidatePath("/");
  if (leadId) revalidatePath(`/leads/${leadId}`);
}

export async function crearLead(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const datos = leadSchema.safeParse(Object.fromEntries(formData));
  if (!datos.success) return { error: primerError(datos.error) };

  const { data, error } = await s.supabase.from("leads").insert(datos.data).select("id").single();
  if (error) return { error: mensajeError(error.code) };

  refrescar();
  redirect(`/leads/${data.id}`);
}

export async function actualizarLead(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const id = uuid.safeParse(formData.get("id"));
  const datos = leadSchema.safeParse(Object.fromEntries(formData));
  if (!id.success || !datos.success) return { error: datos.success ? "Identificador inválido." : primerError(datos.error) };

  const { error } = await s.supabase.from("leads").update(datos.data).eq("id", id.data).is("deleted_at", null);
  if (error) return { error: mensajeError(error.code) };
  refrescar(id.data);
  return { ok: true };
}

/** Cambia de etapa desde el embudo (formulario de un solo botón por tarjeta). */
export async function moverEtapa(formData: FormData): Promise<void> {
  const s = await sesionEscritura();
  if (!s) return;
  const datos = moverEtapaSchema.safeParse(Object.fromEntries(formData));
  if (!datos.success) return;
  const { error } = await s.supabase.from("leads").update({ etapa: datos.data.etapa }).eq("id", datos.data.id).is("deleted_at", null);
  if (error) throw new Error("No se pudo cambiar la etapa.");
  refrescar(datos.data.id);
}

/** Botón "Avanzar" del embudo: la etapa destino se calcula en el servidor, nunca se recibe del cliente. */
export async function avanzarEtapa(formData: FormData): Promise<void> {
  const s = await sesionEscritura();
  if (!s) return;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;

  const { data: lead, error: errLead } = await s.supabase.from("leads").select("etapa").eq("id", id.data).is("deleted_at", null).maybeSingle();
  if (errLead) throw new Error("No se pudo leer el lead.");
  if (!lead) return;

  const { status } = await getCatalogs();
  const destino = siguienteEtapa(lead.etapa, status.list("lead_etapa").map((e) => e.codigo));
  if (!destino) return;

  // Condición sobre la etapa leída: si otro usuario la cambió entretanto, no se pisa su cambio.
  const { error } = await s.supabase.from("leads").update({ etapa: destino }).eq("id", id.data).eq("etapa", lead.etapa).is("deleted_at", null);
  if (error) throw new Error("No se pudo avanzar la etapa.");
  refrescar(id.data);
}

export async function agregarNota(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const datos = notaSchema.safeParse(Object.fromEntries(formData));
  if (!datos.success) return { error: primerError(datos.error) };

  const { error } = await s.supabase.from("lead_events").insert({
    lead_id: datos.data.lead_id,
    tipo: "nota",
    detalle: { texto: datos.data.texto },
    actor_id: s.profile.id,
  });
  if (error) return { error: mensajeError(error.code) };
  refrescar(datos.data.lead_id);
  return { ok: true };
}

/** Registra un mensaje saliente (lo enviado al prospecto) o interno. Los entrantes llegan por la ingesta. */
export async function registrarMensaje(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const datos = mensajeSchema.safeParse(Object.fromEntries(formData));
  if (!datos.success) return { error: primerError(datos.error) };

  const { error } = await s.supabase.from("lead_messages").insert({ ...datos.data, autor_id: s.profile.id });
  if (error) return { error: mensajeError(error.code) };
  refrescar(datos.data.lead_id);
  return { ok: true };
}

/** Convierte el lead en cliente del ERP (o lo enlaza con uno existente) de forma atómica. */
export async function convertirLead(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Identificador inválido." };

  const { data, error } = await s.supabase.rpc("convertir_lead_a_cliente", { p_lead_id: id.data });
  if (error) return { error: error.code === "42501" ? MSG_SIN_PERMISO : "No se pudo convertir el lead." };
  refrescar(id.data);
  revalidatePath("/clientes");
  redirect(`/clientes/${data}`);
}

/** Analiza el lead con IA (o con la clasificación determinista si no hay IA disponible). */
export async function analizarConIa(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Identificador inválido." };

  try {
    const r = await aplicarAnalisis(id.data);
    refrescar(id.data);
    return { ok: true, mensaje: r.origen === "ia" ? "Análisis de IA aplicado." : "Análisis aplicado (clasificación básica: la IA no está disponible)." };
  } catch {
    return { error: "No se pudo analizar el lead." };
  }
}

/** Borrado lógico (admin). El historial queda en la base. */
export async function eliminarLead(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSessionProfile();
  if (!s.isAdmin) return SIN_PERMISO;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Identificador inválido." };

  const { error } = await s.supabase.from("leads").update({ deleted_at: new Date().toISOString() }).eq("id", id.data).is("deleted_at", null);
  if (error) return { error: mensajeError(error.code) };
  refrescar(id.data);
  redirect("/leads");
}

export async function marcarAlertaLeida(formData: FormData): Promise<void> {
  const s = await sesionEscritura();
  if (!s) return;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;
  await s.supabase.from("lead_alerts").update({ leida: true }).eq("id", id.data);
  revalidatePath("/leads/bandeja");
}
