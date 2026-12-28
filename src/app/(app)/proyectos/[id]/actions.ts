"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { mensajeError } from "@/lib/parse";
import { opcional, uuid } from "@/lib/schemas/cliente";
import { proyectoEditSchema, seguimientoSchema } from "@/lib/schemas/proyecto";
import { documentoSchema, quitarDocumentoSchema } from "@/lib/schemas/documento";
import {
  avanceSchema,
  etapaEditSchema,
  etapaNuevaSchema,
  etapaQuitarSchema,
  itemEditSchema,
  itemNuevoSchema,
  itemQuitarSchema,
} from "@/lib/schemas/etapa";
import { DOCUMENTOS_BUCKET, DOCUMENTO_MIME } from "@/lib/documentos";
import { normalizar } from "@/lib/informe-site-tipos";
import { clavesDuplicadas, informePayloadSchema } from "@/lib/schemas/informe";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionState } from "@/lib/action-state";

const SIN_PERMISO: ActionState = { error: "No tienes permiso para esta acción." };
const primerError = (e: z.ZodError) => e.issues[0]?.message ?? "Datos inválidos.";

async function sesionEscritura() {
  const s = await getSessionProfile();
  return s.canWrite ? s : null;
}
function refrescar(projectId: string): ActionState {
  revalidatePath(`/proyectos/${projectId}`);
  revalidatePath("/proyectos");
  revalidatePath("/");
  return { ok: true };
}

export async function actualizarProyecto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = proyectoEditSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { id, valor_neto, ...campos } = p.data;
  // valor_neto ausente = proyecto con monto manual: no se toca. IVA y total los calcula el trigger.
  const cambios = valor_neto === undefined ? campos : { ...campos, valor_neto };
  const { error } = await s.supabase.from("projects").update(cambios).eq("id", id).is("deleted_at", null);
  if (error) return { error: mensajeError(error.code) };
  return refrescar(id);
}

export async function registrarSeguimiento(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = seguimientoSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  // La fecha por defecto (ahora) la pone la base; el trigger copia estado y pendientes al proyecto.
  const { error } = await s.supabase.from("project_updates").insert({ ...p.data, created_by: s.profile.id });
  if (error) return { error: mensajeError(error.code) };
  return refrescar(p.data.project_id);
}

const edicionSeguimiento = z.object({
  id: uuid,
  project_id: uuid,
  resumen: z.string().trim().min(1, "El resumen es obligatorio.").max(500),
  detalle: opcional(4000),
});

export async function editarSeguimiento(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = edicionSeguimiento.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { data, error } = await s.supabase
    .from("project_updates")
    .update({ resumen: p.data.resumen, detalle: p.data.detalle })
    .eq("id", p.data.id)
    .eq("project_id", p.data.project_id)
    .select("id");
  if (error) return { error: mensajeError(error.code) };
  if (!data?.length) return { error: "Solo el autor o un administrador puede editar este seguimiento." };
  return refrescar(p.data.project_id);
}

export async function borrarSeguimiento(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = z.object({ id: uuid, project_id: uuid }).safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { data, error } = await s.supabase
    .from("project_updates")
    .delete()
    .eq("id", p.data.id)
    .eq("project_id", p.data.project_id)
    .select("id");
  if (error) return { error: mensajeError(error.code) };
  if (!data?.length) return { error: "Solo el autor o un administrador puede eliminar este seguimiento." };
  return refrescar(p.data.project_id);
}

/** Borrado lógico: solo admin y escribiendo el código del proyecto para confirmar. */
export async function eliminarProyecto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSessionProfile();
  if (!s.isAdmin) return SIN_PERMISO;
  const p = z.object({ id: uuid, confirmacion: z.string().trim() }).safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { data: proy } = await s.supabase.from("projects").select("codigo").eq("id", p.data.id).is("deleted_at", null).maybeSingle();
  if (!proy) return { error: "El proyecto no existe." };
  if (p.data.confirmacion !== proy.codigo) return { error: `Escribe el código ${proy.codigo} para confirmar.` };

  const { error } = await s.supabase.from("projects").update({ deleted_at: new Date().toISOString() }).eq("id", p.data.id);
  if (error) return { error: mensajeError(error.code) };
  refrescar(p.data.id);
  redirect("/proyectos");
}

/** Borra un objeto subido que no llegó a registrarse (el usuario no puede borrar en Storage: solo admin). */
async function descartarObjeto(ruta: string) {
  try {
    await createAdminClient().storage.from(DOCUMENTOS_BUCKET).remove([ruta]);
  } catch {
    // Queda un objeto huérfano sin registro en `documents`: no es accesible desde la app.
  }
}

/**
 * Registra un documento que el navegador ya subió a Storage (con la sesión del usuario: la RLS exige
 * permiso de escritura y la ruta <project_id>/<archivo>). Tamaño y tipo se leen del objeto real, no del formulario.
 */
export async function registrarDocumento(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = documentoSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };
  const d = p.data;

  const archivo = d.storage_path.slice(d.project_id.length + 1);
  const { data: objetos, error: errLista } = await s.supabase.storage
    .from(DOCUMENTOS_BUCKET)
    .list(d.project_id, { search: archivo, limit: 10 });
  const objeto = objetos?.find((o) => o.name === archivo);
  if (errLista || !objeto) return { error: "No se encontró el archivo subido. Intenta de nuevo." };

  const size = Number(objeto.metadata?.size);
  const mime = String(objeto.metadata?.mimetype ?? "");
  if (!Number.isInteger(size) || size < 1 || !(mime in DOCUMENTO_MIME)) {
    await descartarObjeto(d.storage_path);
    return { error: "El archivo subido no es válido." };
  }

  const { error } = await s.supabase.from("documents").insert({
    project_id: d.project_id,
    tipo: d.tipo,
    nombre: d.nombre,
    storage_path: d.storage_path,
    mime_type: mime,
    size_bytes: size,
  });
  if (error) {
    await descartarObjeto(d.storage_path);
    return { error: mensajeError(error.code) };
  }
  return refrescar(d.project_id);
}

const INFORME_MAX_CHARS = 1_500_000;

/**
 * Aplica al proyecto un informe del Site que el NAVEGADOR ya leyó del Excel (exceljs no corre en el Worker).
 * Se revalida todo en el servidor y la función SQL es idempotente y atómica (ver aplicar_informe_site).
 */
export async function aplicarInformeSite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const projectId = uuid.safeParse(formData.get("project_id"));
  const bruto = formData.get("payload");
  if (!projectId.success || typeof bruto !== "string" || bruto.length > INFORME_MAX_CHARS) return { error: "Datos del informe inválidos." };

  let json: unknown;
  try {
    json = JSON.parse(bruto);
  } catch {
    return { error: "Datos del informe inválidos." };
  }
  const p = informePayloadSchema.safeParse(json);
  if (!p.success) return { error: `El informe no es válido: ${primerError(p.error)}` };
  const dup = clavesDuplicadas(p.data);
  if (dup) return { error: `El informe tiene filas repetidas (${dup}).` };
  const { proyecto, actividades, materiales, gastos } = p.data;
  const id = projectId.data;

  const { data: proy, error: errProy } = await s.supabase.from("projects").select("codigo_externo").eq("id", id).maybeSingle();
  if (errProy || !proy) return { error: "No se pudo leer el proyecto." };
  if (proy.codigo_externo && normalizar(proy.codigo_externo) !== normalizar(proyecto)) {
    return { error: `El informe es de "${proyecto}" y este proyecto está vinculado a "${proy.codigo_externo}".` };
  }
  if (!proy.codigo_externo) {
    const { error } = await s.supabase.from("projects").update({ codigo_externo: proyecto }).eq("id", id);
    if (error) return { error: error.code === "23505" ? `"${proyecto}" ya está vinculado a otro proyecto.` : mensajeError(error.code) };
  }

  const { data, error } = await s.supabase.rpc("aplicar_informe_site", { p_project_id: id, p_payload: { actividades, materiales, gastos } });
  if (error) return { error: mensajeError(error.code) };

  const eliminados = Number((data as { eliminados?: number } | null)?.eliminados ?? 0);
  return {
    ...refrescar(id),
    mensaje:
      `Informe aplicado: ${actividades.length} actividades, ${materiales.length} materiales, ${gastos.length} gastos` +
      (eliminados ? ` (${eliminados} filas que ya no estaban en el informe se quitaron).` : "."),
  };
}

/** Baja lógica: el documento deja de verse, el archivo se conserva en Storage. */
export async function quitarDocumento(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = quitarDocumentoSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase
    .from("documents")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", p.data.id)
    .eq("project_id", p.data.project_id)
    .is("deleted_at", null);
  if (error) return { error: mensajeError(error.code) };
  return refrescar(p.data.project_id);
}

// ───────────────────────── Etapas e ítems con avance ─────────────────────────

export async function crearEtapa(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = etapaNuevaSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { data: ultima, error: errOrden } = await s.supabase
    .from("project_phases")
    .select("orden")
    .eq("project_id", p.data.project_id)
    .order("orden", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errOrden) return { error: mensajeError(errOrden.code) };

  const { error } = await s.supabase.from("project_phases").insert({ ...p.data, orden: (ultima?.orden ?? 0) + 1 });
  if (error) return { error: error.code === "23505" ? "Ya existe una etapa con ese nombre." : mensajeError(error.code) };
  return refrescar(p.data.project_id);
}

export async function renombrarEtapa(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = etapaEditSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase
    .from("project_phases")
    .update({ nombre: p.data.nombre })
    .eq("id", p.data.id)
    .eq("project_id", p.data.project_id);
  if (error) return { error: error.code === "23505" ? "Ya existe una etapa con ese nombre." : mensajeError(error.code) };
  return refrescar(p.data.project_id);
}

/** Solo etapas vacías: la base las protege con FK restrictiva (hay que mover o quitar los ítems antes). */
export async function eliminarEtapa(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = etapaQuitarSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase.from("project_phases").delete().eq("id", p.data.id).eq("project_id", p.data.project_id);
  if (error) return { error: error.code === "23503" ? "La etapa tiene ítems: muévelos o quítalos primero." : mensajeError(error.code) };
  return refrescar(p.data.project_id);
}

/** Ítem de seguimiento: cantidad 1 y costo 0 (los costos se planifican aparte); parte en 0 % de avance. */
export async function crearItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = itemNuevoSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase.from("project_items").insert({ ...p.data, cantidad: 1, costo_unitario: 0 });
  if (error) return { error: mensajeError(error.code) };
  return refrescar(p.data.project_id);
}

export async function editarItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = itemEditSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase
    .from("project_items")
    .update({ descripcion: p.data.descripcion, phase_id: p.data.phase_id })
    .eq("id", p.data.id)
    .eq("project_id", p.data.project_id);
  if (error) return { error: mensajeError(error.code) };
  return refrescar(p.data.project_id);
}

export async function registrarAvance(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = avanceSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase
    .from("project_items")
    .update({ avance_pct: p.data.avance_pct })
    .eq("id", p.data.id)
    .eq("project_id", p.data.project_id);
  if (error) return { error: mensajeError(error.code) };
  return refrescar(p.data.project_id);
}

export async function eliminarItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await sesionEscritura();
  if (!s) return SIN_PERMISO;
  const p = itemQuitarSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: primerError(p.error) };

  const { error } = await s.supabase.from("project_items").delete().eq("id", p.data.id).eq("project_id", p.data.project_id);
  if (error) return { error: mensajeError(error.code) };
  return refrescar(p.data.project_id);
}
