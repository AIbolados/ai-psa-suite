import { z } from "zod";
import { DOCUMENTO_MAX_BYTES, DOCUMENTO_MIME, rutaValida } from "@/lib/documentos";
import { uuid } from "./cliente";

/** Registro de un documento ya subido a Storage. El servidor revalida tamaño y tipo contra el objeto real. */
export const documentoSchema = z
  .object({
    project_id: uuid,
    tipo: z.string().regex(/^[a-z0-9_]+$/, "Tipo de documento inválido.").max(60),
    nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(200, "El nombre es demasiado largo."),
    storage_path: z.string().max(300),
    mime_type: z.string().refine((m) => m in DOCUMENTO_MIME, "Tipo de archivo no permitido."),
    size_bytes: z.coerce
      .number()
      .int("Tamaño inválido.")
      .min(1, "El archivo está vacío.")
      .max(DOCUMENTO_MAX_BYTES, "El archivo supera los 25 MB."),
  })
  .superRefine((d, ctx) => {
    if (!rutaValida(d.project_id, d.storage_path)) {
      ctx.addIssue({ code: "custom", path: ["storage_path"], message: "La ruta del archivo no corresponde al proyecto." });
    }
  });

export const quitarDocumentoSchema = z.object({ id: uuid, project_id: uuid });
