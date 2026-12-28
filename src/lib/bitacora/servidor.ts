import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { esEtapaAbierta } from "@/lib/leads/schemas";
import { hayLlmConfigurado, llamarLlm } from "@/lib/leads/llm";
import {
  construirPrompt,
  parsearRespuesta,
  resolverTarjetas,
  tarjetasSinIa,
  type Contexto,
  type RefReciente,
  type Tarjeta,
} from "./nucleo";

type Db = Awaited<ReturnType<typeof createClient>>;

// Límites del contexto que se envía a la IA (proyectos recientes primero).
const MAX_PROYECTOS = 200;
const MAX_LEADS = 150;
const MAX_CLIENTES = 200;
const MAX_RECIENTES = 150;

/** Proyectos, leads abiertos, clientes activos e historial reciente para evitar duplicados. */
export async function cargarContexto(supabase: Db): Promise<Contexto> {
  const desde = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const [proy, leads, clientes, updates, notas] = await Promise.all([
    supabase
      .from("v_projects")
      .select("id, codigo, nombre, descripcion, cliente_nombre, estado_general, esperando_a, esperando_motivo, proximo_paso, proximo_paso_fecha")
      .order("codigo", { ascending: false })
      .limit(MAX_PROYECTOS),
    supabase
      .from("leads")
      .select("id, nombre, empresa, etapa, asunto, resumen, mensaje, proximo_paso, proximo_paso_fecha")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(1000),
    supabase
      .from("clients")
      .select("id, nombre")
      .is("deleted_at", null)
      .eq("activo", true)
      .order("nombre", { ascending: true })
      .limit(MAX_CLIENTES),
    supabase
      .from("project_updates")
      .select("project_id, fecha, resumen")
      .gte("fecha", desde)
      .order("fecha", { ascending: false })
      .limit(MAX_RECIENTES),
    supabase
      .from("lead_events")
      .select("lead_id, created_at, detalle")
      .eq("tipo", "nota")
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(MAX_RECIENTES),
  ]);
  if (proy.error) throw new Error("No se pudieron cargar los proyectos.");
  if (leads.error) throw new Error("No se pudieron cargar los leads.");
  if (clientes.error) throw new Error("No se pudieron cargar los clientes.");

  const recientes: RefReciente[] = [
    ...(updates.data ?? []).map((u) => ({
      tipo: "proyecto" as const,
      destinoId: u.project_id,
      fecha: u.fecha.slice(0, 10),
      resumen: u.resumen,
    })),
    ...(notas.data ?? []).flatMap((n) => {
      const det = n.detalle as { texto?: unknown } | null;
      const texto = typeof det?.texto === "string" ? det.texto.trim() : "";
      if (!texto) return [];
      return [
        {
          tipo: "lead" as const,
          destinoId: n.lead_id,
          fecha: n.created_at.slice(0, 10),
          resumen: texto.split("\n")[0] ?? texto,
        },
      ];
    }),
  ];

  return {
    proyectos: (proy.data ?? [])
      .filter((p): p is typeof p & { id: string; codigo: string } => Boolean(p.id && p.codigo))
      .map((p) => ({
        id: p.id,
        codigo: p.codigo,
        nombre: p.nombre ?? "",
        descripcion: p.descripcion,
        cliente: p.cliente_nombre,
        estado: p.estado_general,
        esperando_a: p.esperando_a,
        esperando_motivo: p.esperando_motivo,
        proximo_paso: p.proximo_paso,
        proximo_paso_fecha: p.proximo_paso_fecha,
      })),
    leads: (leads.data ?? []).filter((l) => esEtapaAbierta(l.etapa)).slice(0, MAX_LEADS),
    clientes: clientes.data ?? [],
    recientes,
  };
}

export type Interpretacion = { tarjetas: Tarjeta[]; conIa: boolean; modelo?: string; aviso?: string };

/** Ordena el relato en tarjetas. Si la IA no está o falla, usa el separador/analizador determinista. */
export async function interpretar(texto: string, ctx: Contexto, hoy: string): Promise<Interpretacion> {
  if (!hayLlmConfigurado()) {
    return {
      tarjetas: tarjetasSinIa(texto, ctx, hoy),
      conIa: false,
      aviso: "Modo automático local (sin clave IA): revisa el destino de cada tarjeta.",
    };
  }
  try {
    const { respuesta } = await llamarLlm({ ...construirPrompt(texto, ctx, hoy), json: true, temperatura: 0.1, maxTokens: 4096 });
    const tarjetas = resolverTarjetas(parsearRespuesta(respuesta.contenido), ctx, hoy);
    if (tarjetas.length === 0) throw new Error("sin entradas");
    return { tarjetas, conIa: true, modelo: `${respuesta.proveedor}/${respuesta.modelo}` };
  } catch (e) {
    const motivo = e instanceof Error ? e.message : "error";
    console.warn(`[bitacora] interpretación falló: ${motivo}`);
    return {
      tarjetas: tarjetasSinIa(texto, ctx, hoy),
      conIa: false,
      aviso: "La IA no respondió; ordenamos las líneas automáticamente. Revisa el destino antes de guardar.",
    };
  }
}
