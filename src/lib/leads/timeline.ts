// Texto legible de los eventos de la bitácora de un lead (función pura, sin acceso a datos).

export type EventoLead = {
  tipo: string;
  detalle: unknown;
  actor: string;
};

export type Resolutores = {
  etapa: (codigo: string | null | undefined) => string;
  persona: (id: string | null | undefined) => string;
};

const CAMPOS: Record<string, string> = {
  nombre: "nombre", empresa: "empresa", email: "correo", telefono: "teléfono", rut: "RUT", canal: "canal",
  servicio: "servicio", asunto: "asunto", mensaje: "consulta", presupuesto: "presupuesto", score: "puntaje",
  sentimiento: "sentimiento", resumen: "resumen", proximo_paso: "próximo paso", proximo_paso_fecha: "fecha del próximo paso",
  origen: "origen", referencia_externa: "referencia externa", deleted_at: "eliminación",
};

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function describirEvento(e: EventoLead, r: Resolutores): { titulo: string; texto: string | null } {
  const d = obj(e.detalle);
  switch (e.tipo) {
    case "creado":
      return { titulo: "Lead creado", texto: typeof d.canal === "string" ? `Canal: ${d.canal}` : null };
    case "etapa":
      return { titulo: "Cambio de etapa", texto: `${r.etapa(d.de as string)} → ${r.etapa(d.a as string)}` };
    case "asignado":
      return { titulo: "Responsable", texto: `${d.de ? r.persona(d.de as string) : "Sin asignar"} → ${d.a ? r.persona(d.a as string) : "Sin asignar"}` };
    case "nota":
      return { titulo: "Nota", texto: typeof d.texto === "string" ? d.texto : null };
    case "convertido":
      return { titulo: d.cliente_creado ? "Convertido: cliente creado" : "Convertido: enlazado a cliente existente", texto: null };
    case "ia": {
      const partes = [
        typeof d.servicio === "string" ? `servicio ${d.servicio}` : null,
        typeof d.score === "number" ? `puntaje ${d.score}` : null,
        typeof d.sentimiento === "string" ? `sentimiento ${d.sentimiento}` : null,
      ].filter(Boolean);
      return { titulo: d.origen === "ia" ? "Análisis de IA" : "Clasificación automática", texto: partes.join(" · ") || null };
    }
    case "cambio": {
      const campos = Object.keys(d).map((k) => CAMPOS[k] ?? k);
      return { titulo: "Datos actualizados", texto: campos.length > 0 ? campos.join(", ") : null };
    }
    default:
      return { titulo: e.tipo, texto: null };
  }
}
