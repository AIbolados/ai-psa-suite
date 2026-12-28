import { z } from "zod";
import { emptyToNull } from "@/lib/parse";

/** Campo ausente o vacío → null (un FormData parcial no debe fallar por campos opcionales). */
const vacioANull = (v: unknown) => (v === undefined ? null : emptyToNull(v));

export const opcional = (max: number) => z.preprocess(vacioANull, z.string().trim().max(max).nullable());

export const uuid = z.string().uuid("Identificador inválido.");

/** Fecha de columna `date` ("AAAA-MM-DD") o vacío → null. */
export const fechaOpcional = z.preprocess(
  vacioANull,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha no es válida.")
    .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "La fecha no es válida.")
    .nullable(),
);

export const clienteSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(200),
  rut: opcional(20),
  contacto_nombre: opcional(200),
  contacto_email: z.preprocess(vacioANull, z.string().trim().email("El correo de contacto no es válido.").max(200).nullable()),
  contacto_telefono: opcional(50),
  notas: opcional(2000),
});
