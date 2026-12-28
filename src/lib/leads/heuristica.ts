// Clasificación determinista de leads (respaldo cuando no hay IA disponible y base del puntaje).
// Los códigos de servicio son los de service_types; si el admin agrega otros, caen en "otro".

export type SentimientoLead = "entusiasta" | "neutral" | "dudoso" | "frio" | "molesto";

export type ClasificacionLead = {
  servicio: string;
  justificacion: string;
  rut: string | null;
  sentimiento: SentimientoLead;
  score: number;
  proyecto: { nombre: string; descripcion: string; prioridad: "urgente" | "alta" | "media" | "baja" };
};

type LeadTexto = {
  nombre?: string | null;
  empresa?: string | null;
  asunto?: string | null;
  mensaje?: string | null;
  presupuesto?: string | null;
  email?: string | null;
  telefono?: string | null;
};

const RUT = /\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/;

const SERVICIOS: { codigo: string; patron: RegExp }[] = [
  { codigo: "cableado_estructurado", patron: /(cableado|red de datos|puntos? de red|fibra|rack|certificaci[oó]n|switch|wifi|wi-fi)/i },
  { codigo: "respaldo_energetico", patron: /(\bups\b|bater[ií]a|respaldo|energ[eé]tic|continuidad el[eé]ctrica|generador)/i },
  { codigo: "cctv", patron: /(cctv|c[aá]mara|videovigilancia|grabador|monitoreo|vigilancia)/i },
  { codigo: "control_acceso", patron: /(control de acceso|biom[eé]tric|torniquete|lector|tarjeta de acceso|cerradura|asistencia)/i },
];

export function extraerRut(texto: string): string | null {
  const m = RUT.exec(texto);
  return m ? m[0].toUpperCase() : null;
}

function textoDe(l: LeadTexto): string {
  return [l.nombre, l.empresa, l.asunto, l.mensaje, l.presupuesto].filter(Boolean).join(" ");
}

export function detectarSentimiento(texto: string): SentimientoLead {
  const t = texto.toLowerCase();
  if (/(reclamo|molest|p[eé]sim|inaceptable|llevo (d[ií]as|semanas)|nadie responde|demanda)/.test(t)) return "molesto";
  if (/(excelente|perfecto|de inmediato|cuanto antes|quiero contratar|me interesa|listo para)/.test(t)) return "entusiasta";
  if (/(caro|descuento|comparando|otras cotizaciones|evaluando|dudas?|no estoy seguro)/.test(t)) return "dudoso";
  if (/(solo (una )?consulta|curiosidad|a futuro|m[aá]s adelante|despu[eé]s)/.test(t)) return "frio";
  return "neutral";
}

/** Puntaje 0–100: completitud de datos, señales de compra y urgencia. Determinista y explicable. */
export function calcularScore(l: LeadTexto, servicio: string, sentimiento: SentimientoLead): number {
  let score = 30;
  if (l.email) score += 8;
  if (l.telefono) score += 10;
  if (l.empresa) score += 8;
  if (l.presupuesto) score += 10;
  if (servicio !== "otro") score += 10;
  const largo = (l.mensaje ?? "").trim().length;
  if (largo > 80) score += 6;
  if (largo > 250) score += 4;
  if (sentimiento === "entusiasta") score += 12;
  if (sentimiento === "frio") score -= 15;
  if (sentimiento === "dudoso") score -= 5;
  if (sentimiento === "molesto") score -= 8;
  return Math.max(0, Math.min(100, score));
}

export function clasificarHeuristico(l: LeadTexto): ClasificacionLead {
  const texto = textoDe(l);
  const encontrados: string[] = SERVICIOS.filter((s) => s.patron.test(texto)).map((s) => s.codigo);
  const integral = /(llave en mano|proyecto integral|obra completa)/i.test(texto);

  let servicio = "otro";
  let justificacion = "No se identificó un servicio concreto en el texto del lead.";
  if (encontrados.length >= 2 || integral) {
    servicio = "proyecto_integral";
    justificacion = "Combina varios servicios o pide un proyecto completo.";
  } else if (encontrados.length === 1) {
    servicio = encontrados[0] ?? "otro";
    justificacion = "Palabras clave del servicio detectadas en la solicitud.";
  } else if (/(mantenci[oó]n|mantenimiento|soporte|contrato de servicio)/i.test(texto)) {
    servicio = "mantenimiento_soporte";
    justificacion = "Solicitud de mantención o soporte.";
  }

  const sentimiento = detectarSentimiento(texto);
  const urgente = /(urgente|falla|ca[ií]do|sin servicio|cuanto antes)/i.test(texto);
  return {
    servicio,
    justificacion,
    rut: extraerRut(texto),
    sentimiento,
    score: calcularScore(l, servicio, sentimiento),
    proyecto: {
      nombre: (l.asunto ?? "").trim().slice(0, 200) || "Servicio por definir",
      descripcion: "Levantamiento de requerimientos y visita técnica inicial.",
      prioridad: urgente ? "alta" : "media",
    },
  };
}
