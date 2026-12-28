import { z } from "zod";
import { clpField } from "@/lib/parse";
import { fechaOpcional, opcional, uuid } from "@/lib/schemas/cliente";

const codigoCatalogo = z.string().trim().regex(/^[a-z0-9_]+$/, "Selección inválida.");
const uuidOpcional = z.preprocess((v) => (v === "" || v === undefined ? null : v), uuid.nullable());

export const proyectoNuevoSchema = z.object({
  client_id: uuid,
  nombre: z.string().trim().min(1, "El nombre del proyecto es obligatorio.").max(300),
  tipo_servicio: codigoCatalogo,
  prioridad: codigoCatalogo,
  responsable_id: uuidOpcional,
  cotizacion_nro: opcional(50),
  cotizacion_fecha: fechaOpcional,
  valor_neto: clpField.optional().transform((v) => v ?? null),
  descripcion: opcional(4000),
});

const ESTADOS_EJECUCION = ["pendiente", "en_ejecucion", "ejecutado", "suspendido", "na"] as const;
const ESTADOS_DOC = ["ok", "pendiente", "na"] as const;
const vacioANull = (v: unknown) => (v === "" || v === undefined ? null : v);
const override = z.preprocess(vacioANull, z.enum(ESTADOS_DOC).nullable());

export const proyectoEditSchema = z.object({
  id: uuid,
  nombre: z.string().trim().min(1, "El nombre del proyecto es obligatorio.").max(300),
  descripcion: opcional(4000),
  tipo_servicio: codigoCatalogo,
  prioridad: codigoCatalogo,
  responsable_id: uuidOpcional,
  cotizacion_nro: opcional(50),
  cotizacion_fecha: fechaOpcional,
  plazo_oc_dias: z.coerce.number().int("El plazo debe ser un número entero.").min(1, "El plazo debe ser de al menos 1 día.").max(3650),
  purchase_order_id: uuidOpcional,
  probe_nro: opcional(50),
  estado_ejecucion: z.enum(ESTADOS_EJECUCION),
  invoice_id: uuidOpcional,
  // Ausente en proyectos con monto manual (se muestran de solo lectura).
  valor_neto: clpField.optional(),
  override_cotizacion: override,
  override_oc: override,
  override_probe: override,
  observaciones: opcional(4000),
});

export const seguimientoSchema = z.object({
  project_id: uuid,
  resumen: z.string().trim().min(1, "El resumen es obligatorio.").max(500),
  detalle: opcional(4000),
  traspaso_a: uuidOpcional,
  estado_despues: z.preprocess(vacioANull, z.enum(ESTADOS_EJECUCION).nullable()),
  esperando_a: opcional(200),
  esperando_motivo: opcional(500),
  proximo_paso: opcional(500),
  proximo_paso_fecha: fechaOpcional,
});
