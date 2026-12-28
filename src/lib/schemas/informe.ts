import { z } from "zod";

// El navegador lee el Excel y manda estos datos ya normalizados; el servidor NO confía y los revalida
// con las mismas reglas que el parser (y la base de datos aplica sus propios CHECK y RLS).
const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.").nullable();
const texto = (max: number) => z.string().trim().min(1).max(max);
const textoOpc = (max: number) => z.string().trim().max(max).nullable();
const monto = z.number().int().min(0).max(1_000_000_000);
const cantidad = z.number().min(0).max(1_000_000);

export const UNIDADES_INFORME = ["un", "m", "kg", "gl", "hh", "caja", "rollo", "tira"] as const;
export const CATEGORIAS_GASTO_INFORME = ["transporte", "alojamiento", "alimentacion"] as const;

export const informePayloadSchema = z.object({
  proyecto: texto(200),
  actividades: z
    .array(
      z.object({
        clave: texto(200),
        descripcion: texto(300),
        responsable: textoOpc(200),
        horas: cantidad.refine((n) => n > 0, "Las horas previstas deben ser > 0."),
        horas_reales: z.null(),
        costo_hora: monto,
        avance_pct: z.number().int().min(0).max(100),
        ini_prog: fechaIso,
        fin_prog: fechaIso,
        ini_real: fechaIso,
        fin_real: fechaIso,
        notas: textoOpc(1000),
      }),
    )
    .max(500),
  materiales: z
    .array(
      z.object({
        clave: texto(200),
        descripcion: texto(300),
        unidad: z.enum(UNIDADES_INFORME),
        prevista: cantidad.refine((n) => n > 0, "La cantidad prevista debe ser > 0."),
        recibida: cantidad,
        consumida: cantidad,
        devuelta: cantidad,
        costo_unitario: monto,
        notas: textoOpc(1000),
      }),
    )
    .max(500),
  gastos: z
    .array(
      z.object({
        clave: texto(200),
        descripcion: texto(300),
        responsable: textoOpc(200),
        categoria: z.enum(CATEGORIAS_GASTO_INFORME),
        fecha: fechaIso,
        previsto: monto,
        real: monto,
        comprobante: textoOpc(200),
        notas: textoOpc(1000),
      }),
    )
    .max(500),
});
export type InformePayload = z.infer<typeof informePayloadSchema>;

/** Claves únicas dentro del informe (la función SQL las usa para casar filas). */
export function clavesDuplicadas(p: InformePayload): string | null {
  const vistas = new Set<string>();
  for (const k of [...p.actividades, ...p.materiales, ...p.gastos].map((x) => x.clave)) {
    if (vistas.has(k)) return k;
    vistas.add(k);
  }
  return null;
}
