import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json, TablesUpdate } from "@/lib/database.types";
import { analizarLead, type LeadParaIa } from "./ia";
import type { IngestInput } from "./schemas";

// Operaciones del módulo Leads que corren con la secret key (saltan RLS): ingesta por webhook y análisis
// de IA. Quien las invoque debe haber autorizado antes (secreto del webhook o permiso de escritura).

const COLUMNAS_IA = "id, nombre, empresa, email, telefono, asunto, mensaje, presupuesto, canal";

async function serviciosActivos(admin: ReturnType<typeof createAdminClient>): Promise<string[]> {
  const { data } = await admin.from("service_types").select("code").eq("activo", true);
  return (data ?? []).map((s) => s.code);
}

/**
 * Analiza el lead con IA (o heurística) y guarda servicio, puntaje, sentimiento, resumen y el proyecto
 * sugerido. Respeta lo que el equipo ya escribió: solo completa resumen y próximo paso si están vacíos.
 */
export async function aplicarAnalisis(leadId: string): Promise<{ origen: "ia" | "heuristica"; requiereHumano: boolean }> {
  const admin = createAdminClient();
  const { data: lead, error } = await admin.from("leads").select(`${COLUMNAS_IA}, resumen, proximo_paso, rut`).eq("id", leadId).is("deleted_at", null).single();
  if (error || !lead) throw new Error("Lead no encontrado.");

  const analisis = await analizarLead(lead as LeadParaIa, await serviciosActivos(admin));

  const cambios: TablesUpdate<"leads"> = {
    servicio: analisis.servicio,
    score: analisis.score,
    sentimiento: analisis.sentimiento,
    ia: {
      origen: analisis.origen,
      justificacion: analisis.justificacion,
      proyecto_sugerido: analisis.proyecto,
      requiere_humano: analisis.requiere_humano,
      motivo_humano: analisis.motivo_humano,
      analizado_en: new Date().toISOString(),
    } satisfies Record<string, Json>,
  };
  if (!lead.resumen && analisis.resumen) cambios.resumen = analisis.resumen;
  if (!lead.proximo_paso && analisis.proximo_paso) cambios.proximo_paso = analisis.proximo_paso;
  if (!lead.rut && analisis.rut) cambios.rut = analisis.rut;

  const { error: upd } = await admin.from("leads").update(cambios).eq("id", leadId);
  if (upd) throw new Error("No se pudo guardar el análisis.");

  await admin.from("lead_events").insert({
    lead_id: leadId,
    tipo: "ia",
    actor: "ia",
    detalle: { origen: analisis.origen, servicio: analisis.servicio, score: analisis.score, sentimiento: analisis.sentimiento },
  });
  if (analisis.requiere_humano) {
    await admin.from("lead_alerts").insert({
      lead_id: leadId,
      tipo: "atencion_humana",
      mensaje: analisis.motivo_humano ?? "La IA recomienda revisión humana.",
    });
  }
  return { origen: analisis.origen, requiereHumano: analisis.requiere_humano };
}

/**
 * Registra un lead entrante (formulario web, Chatwoot, Google Ads…). Idempotente:
 *  - con `referencia_externa`, el mismo identificador nunca crea dos leads;
 *  - sin ella, un mismo correo en los últimos 7 días agrega el mensaje al lead abierto en vez de duplicarlo.
 * El análisis de IA corre solo cuando el lead es nuevo (controla el costo).
 */
export async function ingestarLead(input: IngestInput): Promise<{ leadId: string; creado: boolean }> {
  const admin = createAdminClient();

  const { data: canales } = await admin.from("lead_channels").select("code").eq("activo", true);
  const canal = (canales ?? []).some((c) => c.code === input.canal) ? input.canal : "otro";

  let leadId: string | null = null;

  if (input.referencia_externa) {
    const { data } = await admin.from("leads").select("id").eq("referencia_externa", input.referencia_externa).is("deleted_at", null).maybeSingle();
    leadId = data?.id ?? null;
  } else if (input.email) {
    const desde = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const { data } = await admin
      .from("leads")
      .select("id")
      .ilike("email", input.email.replace(/[\\%_]/g, (c) => `\\${c}`))
      .is("deleted_at", null)
      .not("etapa", "in", "(ganado,descartado)")
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    leadId = data?.id ?? null;
  }

  let creado = false;
  if (!leadId) {
    const { data, error } = await admin
      .from("leads")
      .insert({
        nombre: input.nombre,
        empresa: input.empresa ?? null,
        email: input.email ?? null,
        telefono: input.telefono ?? null,
        rut: input.rut ?? null,
        canal,
        asunto: input.asunto ?? null,
        mensaje: input.mensaje ?? input.contenido ?? null,
        presupuesto: input.presupuesto ?? null,
        origen: input.origen ?? null,
        referencia_externa: input.referencia_externa ?? null,
        metadata: (input.metadata ?? {}) as Json,
      })
      .select("id")
      .single();

    if (error?.code === "23505" && input.referencia_externa) {
      // Carrera: otra petición creó el mismo lead un instante antes → se reutiliza.
      const { data: existente } = await admin.from("leads").select("id").eq("referencia_externa", input.referencia_externa).is("deleted_at", null).single();
      leadId = existente?.id ?? null;
    } else if (error || !data) {
      throw new Error("No se pudo registrar el lead.");
    } else {
      leadId = data.id;
      creado = true;
    }
  }
  if (!leadId) throw new Error("No se pudo registrar el lead.");

  if (input.contenido) {
    const { error } = await admin.from("lead_messages").insert({
      lead_id: leadId,
      direccion: "entrante",
      canal,
      contenido: input.contenido,
      referencia_externa: input.mensaje_referencia ?? null,
    });
    // 23505 = mensaje ya registrado (reintento del origen): no es un error.
    if (error && error.code !== "23505") throw new Error("No se pudo registrar el mensaje.");
  }

  if (creado) {
    try {
      await aplicarAnalisis(leadId);
    } catch (e) {
      // El lead ya existe: un fallo del análisis no debe perderlo ni hacer fallar la ingesta.
      console.warn("[leads/ingesta] análisis omitido:", e instanceof Error ? e.message : "error");
    }
  }
  return { leadId, creado };
}
