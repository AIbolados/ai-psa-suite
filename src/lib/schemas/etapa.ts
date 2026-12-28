import { z } from "zod";
import { emptyToNull } from "@/lib/parse";
import { uuid } from "./cliente";

const nombre = (max: number) => z.string().trim().min(1, "El nombre es obligatorio.").max(max, "El nombre es demasiado largo.");

export const etapaNuevaSchema = z.object({ project_id: uuid, nombre: nombre(120) });
export const etapaEditSchema = z.object({ id: uuid, project_id: uuid, nombre: nombre(120) });
export const etapaQuitarSchema = z.object({ id: uuid, project_id: uuid });

/** "" o ausente → null (ítem sin etapa). */
const etapaOpcional = z.preprocess((v) => (v === undefined ? null : emptyToNull(v)), uuid.nullable());

export const itemNuevoSchema = z.object({ project_id: uuid, phase_id: etapaOpcional, descripcion: nombre(300) });
export const itemEditSchema = z.object({ id: uuid, project_id: uuid, phase_id: etapaOpcional, descripcion: nombre(300) });
export const itemQuitarSchema = z.object({ id: uuid, project_id: uuid });

/** Avance entero 0–100 (acepta "50" o "50%"). */
export const avanceSchema = z.object({
  id: uuid,
  project_id: uuid,
  avance_pct: z
    .string()
    .trim()
    .regex(/^\d{1,3}\s*%?$/, "El avance debe ser un entero entre 0 y 100.")
    .transform((v) => Number.parseInt(v, 10))
    .refine((n) => n >= 0 && n <= 100, "El avance debe estar entre 0 y 100."),
});
