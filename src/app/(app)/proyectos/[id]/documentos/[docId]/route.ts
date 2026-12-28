import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { DOCUMENTOS_BUCKET, nombreDescarga } from "@/lib/documentos";

const SIN_CACHE = { "Cache-Control": "no-store" };

/** Descarga: valida sesión y RLS, y redirige a una URL firmada de 60 segundos (el bucket es privado). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const { id, docId } = await params;
  if (!z.string().uuid().safeParse(id).success || !z.string().uuid().safeParse(docId).success) {
    return new Response("No encontrado", { status: 404, headers: SIN_CACHE });
  }

  const { supabase } = await getSessionProfile();
  const { data: doc } = await supabase
    .from("documents")
    .select("storage_path, nombre")
    .eq("id", docId)
    .eq("project_id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!doc) return new Response("No encontrado", { status: 404, headers: SIN_CACHE });

  const { data, error } = await supabase.storage
    .from(DOCUMENTOS_BUCKET)
    .createSignedUrl(doc.storage_path, 60, { download: nombreDescarga(doc.nombre, doc.storage_path) });
  if (error || !data?.signedUrl) return new Response("No se pudo generar la descarga", { status: 502, headers: SIN_CACHE });

  return new Response(null, { status: 302, headers: { ...SIN_CACHE, Location: data.signedUrl } });
}
