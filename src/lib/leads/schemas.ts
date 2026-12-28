import { z } from "zod";
import { emptyToNull } from "@/lib/parse";
import { fechaOpcional, opcional, uuid } from "@/lib/schemas/cliente";

const codigo = (mensaje: string) => z.string().trim().regex(/^[a-z0-9_]+$/, mensaje);
const vacioANull = (v: unknown) => (v === undefined ? null : emptyToNull(v));

/** Etapas con las que el negocio deja de trabajar el lead (la lógica usa el código; la etiqueta es editable). */
export const ETAPAS_CERRADAS = ["ganado", "descartado"] as const;
export const esEtapaAbierta = (etapa: string) => !(ETAPAS_CERRADAS as readonly string[]).includes(etapa);

export const leadSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(200),
  empresa: opcional(200),
  email: z.preprocess(vacioANull, z.string().trim().email("El correo no es válido.").max(200).nullable()),
  telefono: opcional(50),
  rut: opcional(20),
  canal: codigo("Canal inválido."),
  servicio: codigo("Servicio inválido."),
  asunto: opcional(300),
  mensaje: opcional(5000),
  presupuesto: opcional(100),
  score: z.preprocess(
    (v) => (v === undefined || v === "" ? 50 : v),
    z.coerce.number({ error: "El puntaje debe ser un número." }).int("El puntaje debe ser entero.").min(0, "El puntaje va de 0 a 100.").max(100, "El puntaje va de 0 a 100."),
  ),
  responsable_id: z.preprocess(vacioANull, uuid.nullable()),
  proximo_paso: opcional(500),
  proximo_paso_fecha: fechaOpcional,
});
export type LeadInput = z.infer<typeof leadSchema>;

export const moverEtapaSchema = z.object({ id: uuid, etapa: codigo("Etapa inválida.") });

export const notaSchema = z.object({
  lead_id: uuid,
  texto: z.string().trim().min(1, "Escribe la nota.").max(5000),
});

export const mensajeSchema = z.object({
  lead_id: uuid,
  direccion: z.enum(["saliente", "interno"], { error: "Tipo de mensaje inválido." }),
  canal: z.preprocess(vacioANull, codigo("Canal inválido.").nullable()),
  contenido: z.string().trim().min(1, "Escribe el mensaje.").max(10000),
});

/** Carga de un lead entrante por webhook (formulario web, Chatwoot, Google Ads…). */
export const ingestSchema = z.object({
  nombre: z.string().trim().min(1).max(200),
  empresa: opcional(200).optional(),
  email: z.preprocess(vacioANull, z.string().trim().email().max(200).nullable()).optional(),
  telefono: opcional(50).optional(),
  rut: opcional(20).optional(),
  canal: codigo("canal").default("web"),
  asunto: opcional(300).optional(),
  mensaje: opcional(5000).optional(),
  presupuesto: opcional(100).optional(),
  origen: opcional(300).optional(),
  /** Identificador estable en el sistema de origen (p. ej. "chatwoot:123"): hace la ingesta idempotente. */
  referencia_externa: z.preprocess(vacioANull, z.string().trim().min(1).max(200).nullable()).optional(),
  /** Mensaje del prospecto a registrar en la conversación. */
  contenido: z.preprocess(vacioANull, z.string().trim().min(1).max(10000).nullable()).optional(),
  mensaje_referencia: z.preprocess(vacioANull, z.string().trim().min(1).max(200).nullable()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type IngestInput = z.infer<typeof ingestSchema>;
