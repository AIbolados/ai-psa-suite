import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { clasificarHeuristico, extraerRut, type ClasificacionLead, type SentimientoLead } from "./heuristica";
import { LlmNoDisponible, hayLlmConfigurado, llamarLlm, type IntentoLlm } from "./llm";

export type LeadParaIa = {
  id: string;
  nombre: string;
  empresa: string | null;
  email: string | null;
  telefono: string | null;
  asunto: string | null;
  mensaje: string | null;
  presupuesto: string | null;
  canal: string;
};

export type ResultadoIa = ClasificacionLead & {
  resumen: string | null;
  proximo_paso: string | null;
  requiere_humano: boolean;
  motivo_humano: string | null;
  origen: "ia" | "heuristica";
};

const PRIORIDADES = ["urgente", "alta", "media", "baja"] as const;
const SENTIMIENTOS = ["entusiasta", "neutral", "dudoso", "frio", "molesto"] as const;

const respuestaSchema = z.object({
  servicio: z.string().trim().min(1),
  justificacion: z.string().trim().max(500).default(""),
  rut: z.string().nullable().optional(),
  sentimiento: z.enum(SENTIMIENTOS).default("neutral"),
  score: z.coerce.number().min(0).max(100).default(50),
  proyecto: z
    .object({
      nombre: z.string().trim().max(200).default(""),
      descripcion: z.string().trim().max(1000).default(""),
      prioridad: z.enum(PRIORIDADES).default("media"),
    })
    .default({ nombre: "", descripcion: "", prioridad: "media" }),
  resumen: z.string().trim().max(600).nullable().optional(),
  proximo_paso: z.string().trim().max(300).nullable().optional(),
  requiere_humano: z.boolean().default(false),
  motivo_humano: z.string().trim().max(300).nullable().optional(),
});

function promptSistema(servicios: string[]): string {
  return `Eres el analista comercial de una empresa chilena de infraestructura tecnológica (cableado estructurado, respaldo energético, CCTV, control de acceso, mantenimiento).
Analiza un prospecto y responde ÚNICAMENTE con un objeto JSON con esta forma exacta:
{
  "servicio": uno de [${servicios.join(", ")}],
  "justificacion": "criterio en 1 o 2 oraciones",
  "rut": "12.345.678-9" o null si el texto no trae un RUT chileno,
  "sentimiento": "entusiasta" | "neutral" | "dudoso" | "frio" | "molesto",
  "score": entero 0-100 (probabilidad de compra: datos completos, urgencia, presupuesto, claridad),
  "proyecto": { "nombre": "nombre corto", "descripcion": "alcance inicial", "prioridad": "urgente" | "alta" | "media" | "baja" },
  "resumen": "resumen de 1 o 2 oraciones de lo que pide",
  "proximo_paso": "acción concreta recomendada",
  "requiere_humano": true si hay enojo, monto alto o información ambigua,
  "motivo_humano": "razón si requiere_humano, si no null"
}
Usa "otro" si ningún servicio calza. No inventes datos que el prospecto no entregó.`;
}

/** Registra el consumo de IA (analítica de costos). Un fallo de registro nunca interrumpe el flujo. */
async function registrarUso(leadId: string | null, intentos: IntentoLlm[]): Promise<void> {
  if (intentos.length === 0) return;
  try {
    const admin = createAdminClient();
    await admin.from("lead_llm_usage").insert(
      intentos.map((i) => ({
        lead_id: leadId,
        proveedor: i.proveedor,
        modelo: i.modelo,
        tokens_entrada: i.tokensEntrada,
        tokens_salida: i.tokensSalida,
        latencia_ms: i.latenciaMs,
        ok: i.ok,
      })),
    );
  } catch (e) {
    console.warn("[leads/ia] no se pudo registrar el consumo:", e instanceof Error ? e.message : "error");
  }
}

function desdeHeuristica(lead: LeadParaIa): ResultadoIa {
  const h = clasificarHeuristico(lead);
  return { ...h, resumen: null, proximo_paso: null, requiere_humano: h.sentimiento === "molesto", motivo_humano: h.sentimiento === "molesto" ? "Tono de molestia detectado" : null, origen: "heuristica" };
}

/**
 * Analiza un lead con la cascada de IA y valida la respuesta. Si no hay IA configurada o responde algo
 * inválido, usa la clasificación determinista: el flujo nunca queda bloqueado por la IA.
 * `serviciosValidos` son los códigos activos de service_types (la IA no puede inventar otros).
 */
export async function analizarLead(lead: LeadParaIa, serviciosValidos: string[]): Promise<ResultadoIa> {
  const servicios = serviciosValidos.length > 0 ? serviciosValidos : ["otro"];
  if (!hayLlmConfigurado()) return desdeHeuristica(lead);

  const texto = [
    `Nombre: ${lead.nombre}`,
    `Empresa: ${lead.empresa ?? ""}`,
    `Canal: ${lead.canal}`,
    `Asunto: ${lead.asunto ?? ""}`,
    `Mensaje: ${(lead.mensaje ?? "").slice(0, 3000)}`,
    `Presupuesto: ${lead.presupuesto ?? ""}`,
  ].join("\n");

  let intentos: IntentoLlm[] = [];
  try {
    const { respuesta, intentos: hechos } = await llamarLlm({ sistema: promptSistema(servicios), usuario: texto, json: true });
    intentos = hechos;
    const parsed = respuestaSchema.parse(JSON.parse(respuesta.contenido));
    const base = clasificarHeuristico(lead);
    const servicio = servicios.includes(parsed.servicio) ? parsed.servicio : "otro";
    const rut = parsed.rut && extraerRut(parsed.rut) ? extraerRut(parsed.rut) : base.rut;
    await registrarUso(lead.id, intentos);
    return {
      servicio,
      justificacion: parsed.justificacion || base.justificacion,
      rut,
      sentimiento: parsed.sentimiento as SentimientoLead,
      score: Math.round(parsed.score),
      proyecto: {
        nombre: parsed.proyecto.nombre || base.proyecto.nombre,
        descripcion: parsed.proyecto.descripcion || base.proyecto.descripcion,
        prioridad: parsed.proyecto.prioridad,
      },
      resumen: parsed.resumen ?? null,
      proximo_paso: parsed.proximo_paso ?? null,
      requiere_humano: parsed.requiere_humano,
      motivo_humano: parsed.requiere_humano ? (parsed.motivo_humano ?? "Revisión recomendada por la IA") : null,
      origen: "ia",
    };
  } catch (e) {
    if (e instanceof LlmNoDisponible) intentos = e.intentos;
    await registrarUso(lead.id, intentos);
    console.warn("[leads/ia] uso de clasificación determinista:", e instanceof Error ? e.constructor.name : "error");
    return desdeHeuristica(lead);
  }
}
