"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { mensajeError } from "@/lib/parse";
import { clienteSchema, fechaOpcional, opcional, uuid } from "@/lib/schemas/cliente";
import type { ActionState } from "@/lib/action-state";

const SIN_PERMISO: ActionState = { error: "No tienes permiso para esta acción." };
const primerError = (e: z.ZodError) => e.issues[0]?.message ?? "Datos inválidos.";

async function sesionEscritura() {
  const s = await getSessionProfile();
  return s.canWrite ? s : null;
}
function listo(clientId: string): ActionState {
  revalidatePath(`/clientes/${clientId}`);
  revalidatePath("/clientes");
  return { ok: true };
}

export async function actualizarCliente(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const id = uuid.safeParse(formData.get("id"));
  const datos = clienteSchema.safeParse(Object.fromEntries(formData));
  if (!id.success || !datos.success) return { error: datos.success ? "Identificador inválido." : primerError(datos.error) };

  const { error } = await s.supabase.from("clients").update(datos.data).eq("id", id.data).is("deleted_at", null);
  if (error) return { error: error.code === "23505" ? "Ya existe un cliente con ese nombre." : mensajeError(error.code) };
  return listo(id.data);
}

export async function cambiarActivo(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Identificador inválido." };
  const activo = formData.get("activo") === "true";

  const { error } = await s.supabase.from("clients").update({ activo }).eq("id", id.data).is("deleted_at", null);
  if (error) return { error: mensajeError(error.code) };
  return listo(id.data);
}

/** Borrado lógico: solo admin y solo si el cliente no tiene proyectos activos. */
export async function eliminarCliente(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSessionProfile();
  if (!s.isAdmin) return SIN_PERMISO;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Identificador inválido." };

  const { count, error: errCount } = await s.supabase
    .from("projects")
    .select("id", { count: "exact", head: true })
    .eq("client_id", id.data)
    .is("deleted_at", null);
  if (errCount) return { error: mensajeError(errCount.code) };
  if ((count ?? 0) > 0) return { error: "El cliente tiene proyectos activos; elimínalos o muévelos antes." };

  const { error } = await s.supabase
    .from("clients")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id.data)
    .is("deleted_at", null);
  if (error) return { error: mensajeError(error.code) };
  revalidatePath("/clientes");
  redirect("/clientes");
}

// ── Órdenes de compra ──────────────────────────────────────────
const ocSchema = z.object({
  client_id: uuid,
  numero: z.string().trim().min(1, "El número de OC es obligatorio.").max(50),
  fecha: fechaOpcional,
  notas: opcional(1000),
});

export async function crearOC(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = ocSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase.from("purchase_orders").insert(p.data);
  if (error) return { error: error.code === "23505" ? "Ya existe una OC con ese número para este cliente." : mensajeError(error.code) };
  return listo(p.data.client_id);
}

export async function actualizarOC(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const id = uuid.safeParse(formData.get("id"));
  const p = ocSchema.safeParse(Object.fromEntries(formData));
  if (!id.success || !p.success) return { error: p.success ? "Identificador inválido." : primerError(p.error) };

  const { client_id, ...campos } = p.data;
  const { error } = await s.supabase.from("purchase_orders").update(campos).eq("id", id.data).eq("client_id", client_id);
  if (error) return { error: error.code === "23505" ? "Ya existe una OC con ese número para este cliente." : mensajeError(error.code) };
  return listo(client_id);
}

// ── Facturas ───────────────────────────────────────────────────
const facturaSchema = z.object({
  client_id: uuid,
  numero: opcional(50),
  fecha: fechaOpcional,
});

export async function crearFactura(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = facturaSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase.from("invoices").insert(p.data);
  if (error) return { error: error.code === "23505" ? "Ya existe una factura con ese número para este cliente." : mensajeError(error.code) };
  return listo(p.data.client_id);
}

const pagoSchema = z.object({ id: uuid, client_id: uuid, fecha_pago: fechaOpcional });

export async function marcarPagada(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = pagoSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };
  if (!p.data.fecha_pago) return { error: "Indica la fecha de pago." };

  const { error } = await s.supabase
    .from("invoices")
    .update({ estado_pago: "pagado", fecha_pago: p.data.fecha_pago })
    .eq("id", p.data.id)
    .eq("client_id", p.data.client_id);
  if (error) return { error: mensajeError(error.code) };
  return listo(p.data.client_id);
}

export async function revertirPago(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = pagoSchema.omit({ fecha_pago: true }).safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase
    .from("invoices")
    .update({ estado_pago: "pendiente", fecha_pago: null })
    .eq("id", p.data.id)
    .eq("client_id", p.data.client_id);
  if (error) return { error: mensajeError(error.code) };
  return listo(p.data.client_id);
}
