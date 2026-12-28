"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { mensajeError } from "@/lib/parse";
import type { ActionState } from "@/lib/action-state";
import {
  ALLOWED_IMAGE_MIME,
  MAX_IMAGE_BYTES,
  parseSpecsLines,
  productoSchema,
  slugifyProduct,
} from "@/lib/tienda/schemas";

function extractProductPayload(formData: FormData) {
  const tituloEs = String(formData.get("titulo_es") ?? "").trim();
  const slugRaw = String(formData.get("slug") ?? "").trim();
  const slug = slugifyProduct(slugRaw || tituloEs);

  return productoSchema.safeParse({
    titulo_es: tituloEs,
    titulo_en: String(formData.get("titulo_en") ?? "").trim(),
    slug,
    sku: String(formData.get("sku") ?? "").trim(),
    categoria: String(formData.get("categoria") ?? "energia"),
    precio_clp: formData.get("precio_clp"),
    stock: formData.get("stock") ?? 0,
    en_stock: formData.get("en_stock") === "on",
    estado: String(formData.get("estado") ?? "draft"),
    destacado: formData.get("destacado") === "on",
    garantia_dias: formData.get("garantia_dias") ?? 30,
    orden: formData.get("orden") ?? 100,
    subtitulo_es: String(formData.get("subtitulo_es") ?? "").trim(),
    subtitulo_en: String(formData.get("subtitulo_en") ?? "").trim(),
    descripcion_es: String(formData.get("descripcion_es") ?? "").trim(),
    descripcion_en: String(formData.get("descripcion_en") ?? "").trim(),
    especificaciones_es: parseSpecsLines(String(formData.get("especificaciones_es") ?? "")),
    especificaciones_en: parseSpecsLines(String(formData.get("especificaciones_en") ?? "")),
    imagen_principal: String(formData.get("imagen_principal") ?? "").trim(),
  });
}

async function maybeUploadImage(
  supabase: Awaited<ReturnType<typeof getSessionProfile>>["supabase"],
  formData: FormData,
  slug: string
): Promise<{ url?: string; error?: string }> {
  const file = formData.get("imagen_archivo");
  if (!(file instanceof File) || file.size === 0) return {};

  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    return { error: "Formato de imagen no permitido. Usa WebP, JPG, PNG o AVIF." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { error: "La imagen supera el máximo permitido de 5 MB." };
  }

  const extMap: Record<string, string> = {
    "image/webp": "webp",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/avif": "avif",
  };
  const ext = extMap[file.type] ?? "webp";
  const safeSlug = slugifyProduct(slug) || "producto";
  const objectPath = `${safeSlug}/${Date.now()}.${ext}`;
  const buffer = await file.arrayBuffer();

  const { error } = await supabase.storage.from("store-media").upload(objectPath, buffer, {
    contentType: file.type,
    cacheControl: "2592000",
    upsert: false,
  });

  if (error) {
    return { error: `No se pudo subir la imagen a Storage: ${error.message}` };
  }

  const { data } = supabase.storage.from("store-media").getPublicUrl(objectPath);
  return { url: data.publicUrl };
}

export async function crearProducto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, profile, canWrite } = await getSessionProfile();
  if (!canWrite) return { error: "No tienes permiso para crear productos." };

  const parsed = extractProductPayload(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Revisa los campos del producto." };
  }

  const upload = await maybeUploadImage(supabase, formData, parsed.data.slug);
  if (upload.error) return { error: upload.error };

  const imagenPrincipal = upload.url ?? parsed.data.imagen_principal;
  const imagenes = imagenPrincipal ? [{ url: imagenPrincipal, alt: parsed.data.titulo_es }] : [];

  const { data, error } = await supabase
    .from("store_products")
    .insert({
      ...parsed.data,
      imagen_principal: imagenPrincipal,
      imagenes,
      created_by: profile.id,
      updated_by: profile.id,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { error: "Ya existe un producto activo con ese slug o SKU." };
    }
    return { error: mensajeError(error.code) };
  }

  revalidatePath("/tienda");
  redirect(`/tienda/${data.id}`);
}

export async function actualizarProducto(
  id: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase, profile, canWrite } = await getSessionProfile();
  if (!canWrite) return { error: "No tienes permiso para editar productos." };

  const parsed = extractProductPayload(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Revisa los campos del producto." };
  }

  const upload = await maybeUploadImage(supabase, formData, parsed.data.slug);
  if (upload.error) return { error: upload.error };

  const limpiarImagen = formData.get("quitar_imagen") === "on";
  const imagenPrincipal = limpiarImagen ? "" : (upload.url ?? parsed.data.imagen_principal);
  const imagenes = imagenPrincipal ? [{ url: imagenPrincipal, alt: parsed.data.titulo_es }] : [];

  const { error } = await supabase
    .from("store_products")
    .update({
      ...parsed.data,
      imagen_principal: imagenPrincipal,
      imagenes,
      updated_by: profile.id,
    })
    .eq("id", id)
    .is("deleted_at", null);

  if (error) {
    if (error.code === "23505") {
      return { error: "Otro producto ya utiliza ese slug o SKU." };
    }
    return { error: mensajeError(error.code) };
  }

  revalidatePath("/tienda");
  revalidatePath(`/tienda/${id}`);
  return { ok: true, mensaje: "Producto actualizado correctamente." };
}

export async function toggleEstadoProducto(formData: FormData): Promise<void> {
  const { supabase, profile, canWrite } = await getSessionProfile();
  if (!canWrite) return;

  const id = String(formData.get("id") ?? "");
  const nextEstado = formData.get("estado") === "published" ? "published" : "draft";
  if (!id) return;

  await supabase
    .from("store_products")
    .update({ estado: nextEstado, updated_by: profile.id })
    .eq("id", id)
    .is("deleted_at", null);

  revalidatePath("/tienda");
}

export async function eliminarProducto(formData: FormData): Promise<void> {
  const { supabase, profile, canWrite } = await getSessionProfile();
  if (!canWrite) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await supabase
    .from("store_products")
    .update({ deleted_at: new Date().toISOString(), estado: "draft", updated_by: profile.id })
    .eq("id", id)
    .is("deleted_at", null);

  revalidatePath("/tienda");
  redirect("/tienda");
}

export async function actualizarEstadoPedido(formData: FormData): Promise<void> {
  const { supabase, canWrite } = await getSessionProfile();
  if (!canWrite) return;

  const id = String(formData.get("id") ?? "");
  const estado = String(formData.get("estado_pago") ?? "pendiente");
  if (!id || !["pendiente", "pagado", "despachado", "anulado"].includes(estado)) return;

  await supabase.from("store_orders").update({ estado_pago: estado }).eq("id", id);
  revalidatePath("/tienda");
}
