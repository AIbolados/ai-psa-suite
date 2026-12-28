import { z } from "zod";

// Bitácora conversacional: el usuario cuenta su día en lenguaje natural (voz, texto o lista con viñetas)
// y la IA (o el analizador determinista de respaldo) lo ordena en tarjetas listas para guardar.

export const ESTADOS_BITACORA = ["en_ejecucion", "ejecutado", "suspendido"] as const;
export type EstadoBitacora = (typeof ESTADOS_BITACORA)[number];

export const MAX_TEXTO = 8000;
export const MAX_TARJETAS = 30;

export type RefProyecto = {
  id: string;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  codigo_externo?: string | null;
  cliente: string | null;
  estado: string | null;
  esperando_a: string | null;
  esperando_motivo: string | null;
  proximo_paso: string | null;
  proximo_paso_fecha: string | null;
};

export type RefLead = {
  id: string;
  nombre: string;
  empresa: string | null;
  etapa: string;
  asunto?: string | null;
  resumen?: string | null;
  mensaje?: string | null;
  proximo_paso: string | null;
  proximo_paso_fecha: string | null;
};

export type RefCliente = {
  id: string;
  nombre: string;
};

export type RefReciente = {
  tipo: "proyecto" | "lead";
  destinoId: string;
  fecha: string;
  resumen: string;
};

export type Contexto = {
  proyectos: RefProyecto[];
  leads: RefLead[];
  clientes?: RefCliente[];
  recientes?: RefReciente[];
};

export type Destino = "proyecto" | "lead" | "nuevo_lead" | "nuevo_proyecto" | "sin_asignar";

export type Tarjeta = {
  clave: string;
  destino: Destino;
  proyectoId: string | null;
  leadId: string | null;
  clientId: string | null;
  nuevoClienteNombre: string | null;
  nuevoProyectoNombre: string | null;
  nuevoLeadNombre: string | null;
  nuevoLeadEmpresa: string | null;
  fecha: string | null;
  resumen: string;
  detalle: string | null;
  esperando_a: string | null;
  esperando_motivo: string | null;
  proximo_paso: string | null;
  proximo_paso_fecha: string | null;
  estado_despues: EstadoBitacora | null;
  /** "baja" = la IA no estaba segura del destino: se resalta para revisión. */
  certeza: "alta" | "baja";
  /** Aviso preventivo si se detectó un registro igual o equivalente ya guardado en la BD. */
  yaRegistrado?: string | null;
};

// ─────────────────────────── Fechas ───────────────────────────

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** "AAAA-MM-DD" → fecha UTC (la fecha ya viene en la zona local, así no se corre de día). */
function aFecha(fechaISO: string, dias = 0): Date {
  const [a = 0, m = 1, d = 1] = fechaISO.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias));
}

/** "AAAA-MM-DD" → día de la semana en español. */
export function diaSemana(fechaISO: string): string {
  return DIAS[aFecha(fechaISO).getUTCDay()] ?? "";
}

function sumarDias(fechaISO: string, dias: number): string {
  return aFecha(fechaISO, dias).toISOString().slice(0, 10);
}

/** Acepta solo fechas reales entre 30 días atrás y un año adelante; lo demás se descarta. */
export function fechaValida(valor: unknown, hoy: string): string | null {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  // Rechaza fechas imposibles (ej. 2026-02-30), que Date normalizaría a otro día.
  if (aFecha(valor).toISOString().slice(0, 10) !== valor) return null;
  if (valor < sumarDias(hoy, -30) || valor > sumarDias(hoy, 365)) return null;
  return valor;
}

const MESES: Record<string, string> = {
  ene: "01", enero: "01",
  feb: "02", febrero: "02",
  mar: "03", marzo: "03",
  abr: "04", abril: "04",
  may: "05", mayo: "05",
  jun: "06", junio: "06",
  jul: "07", julio: "07",
  ago: "08", agosto: "08",
  sep: "09", sept: "09", septiembre: "09", setiembre: "09",
  oct: "10", octubre: "10",
  nov: "11", noviembre: "11",
  dic: "12", diciembre: "12",
};

/** Resuelve fechas en encabezados ("Jueves 10:", "9 dic 2026", "dic 9, 2026", "09/12/2026"). */
export function detectarFechaEncabezado(linea: string, hoy: string): string | null {
  const mDiaMesAnio = /\b(\d{1,2})\s+(?:de\s+)?([a-záéíóú]{3,10})\s+(?:de\s+)?(20\d{2})\b/i.exec(linea);
  if (mDiaMesAnio?.[1] && mDiaMesAnio[2] && mDiaMesAnio[3]) {
    const mes = MESES[mDiaMesAnio[2].toLowerCase()];
    if (mes) return fechaValida(`${mDiaMesAnio[3]}-${mes}-${mDiaMesAnio[1].padStart(2, "0")}`, hoy);
  }
  const mMesDiaAnio = /\b([a-záéíóú]{3,10})\s+(\d{1,2}),?\s+(20\d{2})\b/i.exec(linea);
  if (mMesDiaAnio?.[1] && mMesDiaAnio[2] && mMesDiaAnio[3]) {
    const mes = MESES[mMesDiaAnio[1].toLowerCase()];
    if (mes) return fechaValida(`${mMesDiaAnio[3]}-${mes}-${mMesDiaAnio[2].padStart(2, "0")}`, hoy);
  }
  const mNum = /\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/.exec(linea);
  if (mNum?.[1] && mNum[2] && mNum[3]) {
    return fechaValida(`${mNum[3]}-${mNum[2].padStart(2, "0")}-${mNum[1].padStart(2, "0")}`, hoy);
  }

  const m = /\b(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+(\d{1,2})\b/i.exec(linea);
  if (!m?.[1]) return null;
  const dia = Number(m[1]);
  if (dia < 1 || dia > 31) return null;
  // Busca el día coincidente más cercano hacia atrás (hasta 30 días) o dentro de los próximos 7 días.
  for (let delta = 0; delta >= -30; delta--) {
    const f = sumarDias(hoy, delta);
    if (Number(f.slice(8, 10)) === dia) return f;
  }
  for (let delta = 1; delta <= 7; delta++) {
    const f = sumarDias(hoy, delta);
    if (Number(f.slice(8, 10)) === dia) return f;
  }
  return null;
}

// ─────────────────────────── Prompt ───────────────────────────

const una = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

export function construirPrompt(texto: string, ctx: Contexto, hoy: string): { sistema: string; usuario: string } {
  const proyectos = ctx.proyectos
    .map((p) => {
      const desc = una(p.descripcion).slice(0, 80);
      return `${p.codigo} | ${una(p.nombre)}${p.codigo_externo ? ` (${una(p.codigo_externo)})` : ""} | cliente: ${una(p.cliente) || "—"} | estado: ${p.estado ?? "—"}${desc ? ` | ${desc}` : ""}`;
    })
    .join("\n");
  const leads = ctx.leads
    .map((l, i) => {
      const desc = una(l.asunto || l.resumen || l.mensaje).slice(0, 140);
      return `L${i + 1} | ${una(l.nombre)}${l.empresa ? ` | empresa: ${una(l.empresa)}` : ""} | etapa: ${l.etapa}${desc ? ` | ${desc}` : ""}`;
    })
    .join("\n");
  const clientes = (ctx.clientes ?? []).map((c, i) => `C${i + 1} | ${una(c.nombre)}`).join("\n");

  const sistema = [
    "Eres el asistente de bitácora operativa para una empresa de ingeniería, proyectos eléctricos, corrientes débiles e instalaciones.",
    "El usuario puede pegar un parte diario con viñetas, un dictado por voz o un acta de reunión (por ejemplo notas de Google Meet con Resumen, Próximos pasos y Detalles).",
    "Tu tarea: si habla de más de un cliente u obra, SIEMPRE sepáralo en ENTRADAS independientes (una por cliente/obra/prospecto) e INFIERE todos los campos posibles.",
    "",
    "Proceso de análisis obligatorio para CADA cliente u obra mencionada:",
    "1. Revisa si pertenece a CLIENTES ACTIVOS, a LEADS ABIERTOS o a ninguno (nuevo). Acepta variaciones fonéticas o de transcripción (ej. \"Onda\" ↔ \"Honda\", \"F solar\" ↔ \"FF Solar\").",
    "2. Si existe un proyecto coincidente en PROYECTOS (por código, nombre, cliente o descripción), usa tipo = \"proyecto\" y ref = GT-AAAA-NNN.",
    "3. Si NO existe ese proyecto en PROYECTOS y describe trabajo técnico u obra en ejecución (ej. instalación, cableado, desarme, supervisión, reparación, OC/POR nuevo): usa tipo = \"nuevo_proyecto\", asignando client_ref = C<n> si la empresa está en CLIENTES ACTIVOS o nuevo_cliente = \"Nombre\" si no existe todavía como cliente (incluso si solo existía como lead de otro tema), y proyecto_nombre = nombre claro de la obra.",
    "4. Si coincide con un tema comercial/cotización de LEADS ABIERTOS, usa tipo = \"lead\" y ref = L<n>. Si es un prospecto comercial nuevo sin obra en ejecución (ej. Chillán), usa tipo = \"nuevo_lead\".",
    "5. Si es un acta de reunión: FUSIONA los temas repetidos entre Resumen, Próximos pasos y Detalles en una sola entrada por cliente/obra, y OMITE tareas puramente internas sin cliente/obra (inventario interno, sitio web, correos/Zoho, acuerdos internos) y pies de página de Google Meet/Qualtrics.",
    "6. Solo usa tipo = \"otro\" si el usuario escribió explícitamente un único tema interno fuera de actas. Si dudas entre dos opciones existentes, certeza = \"baja\".",
    "",
    "Reglas de extracción (muy importante):",
    "- fecha: si el relato o acta indica fecha (ej. \"Actualización Jueves 10:\" o \"Reunión del 9 dic 2026\"), devuelve AAAA-MM-DD (la más reciente antes o igual a hoy). Si no, null.",
    "- resumen: frase clara y concisa de lo ejecutado (máx. 200 caracteres). Incluye contacto o referencia clave si aporta (ej. \"Inicio cableado piso 2 (Mauricio)\").",
    "- detalle: coloca aquí horarios, supervisión, cantidades secundarias o notas técnicas (ej. \"Supervisión 18:30 a 19:40 y 23:00 a 24:00\"). No inventes datos.",
    "- estado: infiere \"en_ejecucion\" si indica inicio, avance, instalación, desarme o algo pendiente; \"ejecutado\" si indica terminado, listo o entregado; \"suspendido\" si se detuvo; null si es solo comercial.",
    "- terminado: true solo si el trabajo quedó terminado o entregado.",
    "- proximo_paso: infiérelo siempre que diga \"pendiente ...\", \"falta ...\", \"mañana ...\" o \"rearmado\" (ej. \"pendiente rearmado\" -> \"Rearmado\"). proximo_paso_fecha: AAAA-MM-DD si menciona fecha relativa o explícita.",
    "- esperando_a / esperando_motivo: complétalo solo si depende explícitamente de un tercero (ej. \"esperando OC de Pedro\"). Si no, deja null.",
    "",
    "Responde SOLO con JSON válido con esta forma exacta:",
    '{"entradas":[{"tipo":"proyecto|lead|nuevo_proyecto|nuevo_lead|otro","ref":"GT-AAAA-NNN | L<n> | null","client_ref":"C<n> | null","nuevo_cliente":null,"proyecto_nombre":null,"nuevo_lead":{"nombre":"","empresa":""} o null,"fecha":null,"resumen":"","detalle":null,"esperando_a":null,"esperando_motivo":null,"proximo_paso":null,"proximo_paso_fecha":null,"estado":null,"terminado":false,"certeza":"alta|baja"}]}',
  ].join("\n");

  const usuario = [
    `Hoy es ${diaSemana(hoy)} ${hoy} (Chile).`,
    "",
    "PROYECTOS (código | nombre | cliente | estado):",
    proyectos || "(ninguno)",
    "",
    "LEADS ABIERTOS (ref | nombre | empresa | etapa | asunto):",
    leads || "(ninguno)",
    "",
    "CLIENTES ACTIVOS (client_ref | nombre):",
    clientes || "(ninguno)",
    "",
    "LO QUE CUENTA EL USUARIO:",
    '"""',
    texto,
    '"""',
  ].join("\n");

  return { sistema, usuario };
}

// ─────────────────────────── Respuesta de la IA ───────────────────────────

/** Texto opcional tolerante: recorta y trunca en vez de fallar (la salida del modelo no es confiable). */
const textoIa = (max: number) =>
  z.preprocess((v) => {
    if (typeof v === "number") return String(v);
    if (typeof v !== "string") return null;
    const t = v.trim();
    return t && t.toLowerCase() !== "null" ? t.slice(0, max) : null;
  }, z.string().nullable());

const entradaIaSchema = z.object({
  tipo: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
    z.enum(["proyecto", "lead", "nuevo_proyecto", "nuevo_lead", "otro"]).catch("otro"),
  ),
  ref: textoIa(40).optional().default(null),
  client_ref: textoIa(20).optional().default(null),
  nuevo_cliente: textoIa(200).optional().default(null),
  proyecto_nombre: textoIa(200).optional().default(null),
  nuevo_lead: z
    .object({ nombre: textoIa(200).optional().default(null), empresa: textoIa(200).optional().default(null) })
    .nullable()
    .optional()
    .catch(null),
  fecha: z.unknown().optional(),
  resumen: textoIa(500).optional().default(null),
  detalle: textoIa(4000).optional().default(null),
  esperando_a: textoIa(200).optional().default(null),
  esperando_motivo: textoIa(500).optional().default(null),
  proximo_paso: textoIa(500).optional().default(null),
  proximo_paso_fecha: z.unknown().optional(),
  estado: z.enum(ESTADOS_BITACORA).nullable().optional().catch(null),
  terminado: z.boolean().optional().catch(false),
  certeza: z.enum(["alta", "baja"]).optional().catch("baja"),
});
export type EntradaIa = z.infer<typeof entradaIaSchema>;

/** Extrae el JSON aunque venga envuelto en ```json o con texto alrededor. Lanza si no hay JSON utilizable. */
export function parsearRespuesta(contenido: string): EntradaIa[] {
  const inicio = contenido.indexOf("{");
  const fin = contenido.lastIndexOf("}");
  if (inicio < 0 || fin <= inicio) throw new Error("La IA no devolvió JSON.");
  const json: unknown = JSON.parse(contenido.slice(inicio, fin + 1));
  const lista = z.object({ entradas: z.array(z.unknown()) }).parse(json).entradas;
  return lista
    .slice(0, MAX_TARJETAS)
    .map((e) => entradaIaSchema.safeParse(e))
    .filter((r) => r.success)
    .map((r) => r.data);
}

// ─────────────────────────── Resolución contra datos reales ───────────────────────────

/** "GT-2026-35", "gt 2026 035" y "GT-2026-035" son el mismo proyecto. */
export function claveCodigo(codigo: string): string | null {
  const m = /([a-z]{2,4})\W*(\d{4})\W*(\d{1,4})/i.exec(codigo);
  return m?.[1] && m[2] && m[3] ? `${m[1].toUpperCase()}-${m[2]}-${Number(m[3])}` : null;
}

let contador = 0;
const nuevaClave = () => `t${Date.now().toString(36)}${(contador++).toString(36)}`;

function tarjetaBase(resumen: string, detalle: string | null): Tarjeta {
  return {
    clave: nuevaClave(),
    destino: "sin_asignar",
    proyectoId: null,
    leadId: null,
    clientId: null,
    nuevoClienteNombre: null,
    nuevoProyectoNombre: null,
    nuevoLeadNombre: null,
    nuevoLeadEmpresa: null,
    fecha: null,
    resumen,
    detalle,
    esperando_a: null,
    esperando_motivo: null,
    proximo_paso: null,
    proximo_paso_fecha: null,
    estado_despues: null,
    certeza: "baja",
  };
}

/**
 * Convierte las entradas de la IA en tarjetas revisables. Referencias inexistentes quedan "sin asignar".
 * En proyectos y leads, lo que la IA no menciona conserva el pendiente vigente (registrar un seguimiento
 * reemplaza los pendientes del proyecto, así que no se deben borrar por omisión).
 */
export function resolverTarjetas(entradas: EntradaIa[], ctx: Contexto, hoy: string): Tarjeta[] {
  const porCodigo = new Map(ctx.proyectos.map((p) => [claveCodigo(p.codigo) ?? p.codigo, p]));
  const clientes = ctx.clientes ?? [];

  const tarjetas = entradas
    .filter((e) => e.resumen || e.detalle)
    .map((e) => {
      const t = tarjetaBase(e.resumen ?? e.detalle!.slice(0, 200), e.resumen ? e.detalle : null);
      t.certeza = e.certeza ?? "baja";
      t.fecha = fechaValida(e.fecha, hoy);
      const fecha = fechaValida(e.proximo_paso_fecha, hoy);
      const ref = e.ref ?? "";

      const proyecto = e.tipo === "proyecto" ? porCodigo.get(claveCodigo(ref) ?? ref) : undefined;
      const leadIdx = e.tipo === "lead" ? /^L(\d{1,4})$/i.exec(ref.trim()) : null;
      const lead = leadIdx ? ctx.leads[Number(leadIdx[1]) - 1] : undefined;
      const clientIdx = e.client_ref ? /^C(\d{1,4})$/i.exec(e.client_ref.trim()) : null;
      const cliente = clientIdx ? clientes[Number(clientIdx[1]) - 1] : undefined;
      const nuevo = e.nuevo_lead ?? null;

      if (proyecto) {
        t.destino = "proyecto";
        t.proyectoId = proyecto.id;
        t.estado_despues = e.estado ?? (e.terminado ? "ejecutado" : null);
        if (e.terminado) {
          t.esperando_a = e.esperando_a;
          t.esperando_motivo = e.esperando_motivo;
          t.proximo_paso = e.proximo_paso;
          t.proximo_paso_fecha = fecha;
        } else {
          const nuevoEsperando = Boolean(e.esperando_a || e.esperando_motivo);
          t.esperando_a = nuevoEsperando ? e.esperando_a : proyecto.esperando_a;
          t.esperando_motivo = nuevoEsperando ? e.esperando_motivo : proyecto.esperando_motivo;
          const nuevoPaso = Boolean(e.proximo_paso || fecha);
          t.proximo_paso = nuevoPaso ? e.proximo_paso : proyecto.proximo_paso;
          t.proximo_paso_fecha = nuevoPaso ? fecha : proyecto.proximo_paso_fecha;
        }
      } else if (lead) {
        t.destino = "lead";
        t.leadId = lead.id;
        const nuevoPaso = Boolean(e.proximo_paso || fecha);
        t.proximo_paso = nuevoPaso ? e.proximo_paso : lead.proximo_paso;
        t.proximo_paso_fecha = nuevoPaso ? fecha : lead.proximo_paso_fecha;
      } else if (e.tipo === "nuevo_proyecto" && (cliente || e.nuevo_cliente) && e.proyecto_nombre) {
        t.destino = "nuevo_proyecto";
        t.clientId = cliente?.id ?? null;
        t.nuevoClienteNombre = cliente ? null : e.nuevo_cliente;
        t.nuevoProyectoNombre = e.proyecto_nombre;
        t.estado_despues = e.estado ?? (e.terminado ? "ejecutado" : "en_ejecucion");
        t.esperando_a = e.esperando_a;
        t.esperando_motivo = e.esperando_motivo;
        t.proximo_paso = e.proximo_paso;
        t.proximo_paso_fecha = fecha;
      } else if (e.tipo === "nuevo_lead" && nuevo && (nuevo.nombre || nuevo.empresa)) {
        t.destino = "nuevo_lead";
        t.nuevoLeadNombre = nuevo.nombre ?? nuevo.empresa;
        t.nuevoLeadEmpresa = nuevo.empresa;
        t.proximo_paso = e.proximo_paso;
        t.proximo_paso_fecha = fecha;
      } else {
        t.certeza = "baja";
        t.esperando_a = e.esperando_a;
        t.esperando_motivo = e.esperando_motivo;
        t.proximo_paso = e.proximo_paso;
        t.proximo_paso_fecha = fecha;
        t.estado_despues = e.estado ?? (e.terminado ? "ejecutado" : null);
      }
      return t;
    });

  return marcarDuplicados(tarjetas, ctx);
}

// ─────────────────────────── Similitud y anti-duplicados ───────────────────────────

export const normalizarTexto = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

const palabrasSignificativas = (s: string): Set<string> =>
  new Set(
    normalizarTexto(s)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3),
  );

/** Determina si dos resúmenes o nombres describen el mismo registro. */
export function esTextoSimilar(a: string, b: string): boolean {
  const na = normalizarTexto(a).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const nb = normalizarTexto(b).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 16 && nb.length >= 16 && (na.includes(nb) || nb.includes(na))) return true;

  const wa = palabrasSignificativas(na);
  const wb = palabrasSignificativas(nb);
  if (wa.size < 2 || wb.size < 2) return false;
  let comunes = 0;
  for (const w of wa) if (wb.has(w)) comunes++;
  const ratio = comunes / Math.min(wa.size, wb.size);
  return comunes >= 3 && ratio >= 0.65;
}

/** Detecta si una tarjeta apunta a un proyecto/lead o hito ya ingresado en la BD. */
export function marcarDuplicados(tarjetas: Tarjeta[], ctx: Contexto): Tarjeta[] {
  const recientes = ctx.recientes ?? [];
  const clientesPorId = new Map((ctx.clientes ?? []).map((c) => [c.id, normalizarTexto(c.nombre)]));

  return tarjetas.map((t) => {
    const copia: Tarjeta = { ...t };

    // 1. Si propone "nuevo_proyecto" pero ya existe en proyectos del mismo cliente, enlazarlo al proyecto real
    if (copia.destino === "nuevo_proyecto" && copia.nuevoProyectoNombre) {
      const cliNom = copia.clientId
        ? clientesPorId.get(copia.clientId)
        : copia.nuevoClienteNombre
          ? normalizarTexto(copia.nuevoClienteNombre)
          : null;
      const nomProy = normalizarTexto(copia.nuevoProyectoNombre);
      const matchProy = ctx.proyectos.find((p) => {
        const pc = normalizarTexto(p.cliente ?? "");
        if (cliNom && pc && pc !== cliNom && !pc.includes(cliNom) && !cliNom.includes(pc)) return false;
        return esTextoSimilar(p.nombre, nomProy) || (nomProy.length >= 5 && normalizarTexto(p.nombre).includes(nomProy));
      });
      if (matchProy) {
        copia.destino = "proyecto";
        copia.proyectoId = matchProy.id;
        copia.clientId = null;
        copia.nuevoClienteNombre = null;
        copia.nuevoProyectoNombre = null;
      }
    }

    // 2. Si propone "nuevo_lead" pero ya existe un lead abierto con ese nombre
    if (copia.destino === "nuevo_lead" && copia.nuevoLeadNombre) {
      const nomLead = normalizarTexto(copia.nuevoLeadNombre);
      const matchLead = ctx.leads.find((l) => {
        const ln = normalizarTexto(l.nombre);
        const le = normalizarTexto(l.empresa ?? "");
        return ln === nomLead || (le && le === nomLead);
      });
      if (matchLead) {
        copia.destino = "lead";
        copia.leadId = matchLead.id;
        copia.nuevoLeadNombre = null;
        copia.nuevoLeadEmpresa = null;
      }
    }

    // 3. Revisa si ya existe un hito/nota equivalente en los últimos registros de ese proyecto o lead
    if (copia.destino === "proyecto" && copia.proyectoId) {
      const dup = recientes.find(
        (r) => r.tipo === "proyecto" && r.destinoId === copia.proyectoId && esTextoSimilar(copia.resumen, r.resumen),
      );
      if (dup) {
        const f = dup.fecha.split("-").reverse().join("-");
        copia.yaRegistrado = `Ya registrado (${f}): «${dup.resumen.slice(0, 90)}»`;
      }
    } else if (copia.destino === "lead" && copia.leadId) {
      const dup = recientes.find(
        (r) => r.tipo === "lead" && r.destinoId === copia.leadId && esTextoSimilar(copia.resumen, r.resumen),
      );
      if (dup) {
        const f = dup.fecha.split("-").reverse().join("-");
        copia.yaRegistrado = `Ya registrado (${f}): «${dup.resumen.slice(0, 90)}»`;
      }
    }

    return copia;
  });
}

// ─────────────────────────── Respaldo determinista multi-línea ───────────────────────────

function inferirEstadoYProximoPaso(cuerpo: string): {
  estado: EstadoBitacora | null;
  proximoPaso: string | null;
  detalleExtra: string | null;
  resumenLimpio: string;
} {
  let texto = cuerpo.trim();
  const detalles: string[] = [];

  // Extrae bloques entre paréntesis o abiertos al final (ej. "(Supervisión 18:30 a 19:40" o "(20:15 a 22:30, pendiente rearmado")
  const parenCerrados = [...texto.matchAll(/\(([^)]+)\)/g)];
  for (const m of parenCerrados) {
    if (m[1]) detalles.push(m[1].trim());
  }
  texto = texto.replace(/\([^)]*\)/g, " ").trim();
  const parenAbierto = /\(([^)]+)$/.exec(texto);
  if (parenAbierto?.[1]) {
    detalles.push(parenAbierto[1].trim());
    texto = texto.slice(0, parenAbierto.index).trim();
  }

  // Busca "pendiente ..." tanto en el cuerpo como en el detalle
  const todo = [texto, ...detalles].join(" · ");
  const pendMatch = /\bpendiente\s+([^,.;)\n]+)/i.exec(todo);
  const proximoPaso = pendMatch?.[1] ? pendMatch[1].trim().replace(/^de\s+/i, "") : null;
  const pasoFormat = proximoPaso ? proximoPaso.charAt(0).toUpperCase() + proximoPaso.slice(1) : null;

  const norm = normalizarTexto(todo);
  let estado: EstadoBitacora | null = null;
  if (/\b(terminad|listo|finalizad|entregad|completad)\b/.test(norm) && !/\bpendiente\b/.test(norm)) {
    estado = "ejecutado";
  } else if (/\b(suspendid|detenid|pausad)\b/.test(norm)) {
    estado = "suspendido";
  } else if (/\b(inicio|inici|instal|desarm|cableado|avance|pendiente|ejecucion|habilit|reparacion|mantencion)\b/.test(norm)) {
    estado = "en_ejecucion";
  }

  const resumenLimpio = texto.replace(/[.,;:\s]+$/, "").trim();
  return {
    estado,
    proximoPaso: pasoFormat,
    detalleExtra: detalles.length ? detalles.join(" · ") : null,
    resumenLimpio,
  };
}

function tarjetaDesdeLinea(linea: string, ctx: Contexto, fecha: string | null): Tarjeta {
  const sinVineta = linea.replace(/^\s*[-•*]\s*/, "").trim();
  const sep = /^([^:]{2,70}):\s+(.+)$/.exec(sinVineta);
  const encabezado = sep?.[1]?.trim() ?? "";
  const cuerpo = sep?.[2]?.trim() ?? sinVineta;

  const { estado, proximoPaso, detalleExtra, resumenLimpio } = inferirEstadoYProximoPaso(cuerpo);
  const primeraFrase = (cuerpo.split(/(?<=[.!?])\s|\n/)[0] ?? cuerpo).slice(0, 200);
  const usarTextoCompleto = !encabezado && !detalleExtra;
  const t = tarjetaBase(
    (usarTextoCompleto ? primeraFrase : resumenLimpio || sinVineta).slice(0, 200),
    usarTextoCompleto ? cuerpo.slice(0, 4000) : detalleExtra,
  );
  t.fecha = fecha;
  t.estado_despues = estado;
  t.proximo_paso = proximoPaso;

  // 1) Coincidencia exacta por código GT-AAAA-NNN
  const codigos = new Set(
    [...sinVineta.matchAll(/\b[a-z]{2}\W?\d{4}\W?\d{1,4}\b/gi)].map((m) => claveCodigo(m[0])).filter((c): c is string => c !== null),
  );
  if (codigos.size === 1) {
    const [codigo] = codigos;
    const p = ctx.proyectos.find((x) => claveCodigo(x.codigo) === codigo);
    if (p) {
      t.destino = "proyecto";
      t.proyectoId = p.id;
      t.certeza = "alta";
      t.esperando_a = p.esperando_a;
      t.esperando_motivo = p.esperando_motivo;
      t.proximo_paso = proximoPaso ?? p.proximo_paso;
      t.proximo_paso_fecha = proximoPaso ? null : p.proximo_paso_fecha;
      return t;
    }
  }

  // 2) Si tiene encabezado "Cliente - Obra / Contacto: ..."
  if (encabezado) {
    const partes = encabezado.split(/\s+[-–]\s+/).map((x) => x.trim()).filter(Boolean);
    const clienteNom = partes[0] ?? encabezado;
    const refObra = partes.slice(1).join(" - ");
    const normCliente = normalizarTexto(clienteNom);
    const normObra = normalizarTexto(refObra);
    const clientes = ctx.clientes ?? [];

    const tokens = (s: string) =>
      normalizarTexto(s)
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3);
    const obraTokens = tokens(`${refObra} ${resumenLimpio}`);

    const cliente = clientes.find((c) => normalizarTexto(c.nombre).includes(normCliente) || normCliente.includes(normalizarTexto(c.nombre)));
    const proyCliente = ctx.proyectos.filter((p) => {
      const pc = normalizarTexto(p.cliente ?? "");
      return pc === normCliente || (pc.length >= 3 && (pc.includes(normCliente) || normCliente.includes(pc)));
    });
    const proyMatch = proyCliente.find((p) => {
      const textoProy = normalizarTexto(`${p.nombre} ${p.descripcion ?? ""} ${p.codigo_externo ?? ""}`);
      if (normObra && textoProy.includes(normObra)) return true;
      const coincidencias = obraTokens.filter((tok) => textoProy.includes(tok));
      return coincidencias.length >= 2;
    });

    if (proyMatch) {
      t.destino = "proyecto";
      t.proyectoId = proyMatch.id;
      t.certeza = "alta";
      return t;
    }

    const leadsCliente = ctx.leads.filter(
      (l) => normalizarTexto(l.empresa || l.nombre) === normCliente || normalizarTexto(l.nombre).includes(normCliente),
    );
    const leadExacto = normObra
      ? leadsCliente.find((l) => {
          const textoLead = normalizarTexto(`${l.asunto || ""} ${l.resumen || ""} ${l.mensaje || ""}`);
          return textoLead.includes(normObra) || tokens(refObra).filter((tok) => textoLead.includes(tok)).length >= 2;
        })
      : leadsCliente.length === 1
        ? leadsCliente[0]
        : undefined;

    if (leadExacto && !/\bpor\d+/i.test(refObra)) {
      t.destino = "lead";
      t.leadId = leadExacto.id;
      t.certeza = leadsCliente.length === 1 ? "alta" : "baja";
      if (refObra && !t.resumen.toLowerCase().includes(refObra.toLowerCase())) {
        t.resumen = `${t.resumen} (${refObra})`.slice(0, 200);
      }
      t.proximo_paso = proximoPaso ?? leadExacto.proximo_paso;
      return t;
    }

    if (cliente || /\bpor\d+/i.test(refObra) || estado === "en_ejecucion" || estado === "ejecutado") {
      t.destino = "nuevo_proyecto";
      t.clientId = cliente?.id ?? null;
      t.nuevoClienteNombre = cliente ? null : clienteNom;
      t.nuevoProyectoNombre = (refObra ? `${refObra} — ${t.resumen}` : t.resumen).slice(0, 160);
      t.estado_despues = estado ?? "en_ejecucion";
      t.certeza = cliente ? "alta" : "baja";
      return t;
    }
  } else {
    // Sin encabezado "Cliente:": intenta reconocer un único cliente o lead mencionado en la línea (incluye tolerancia fonética)
    const fon = (s: string) =>
      normalizarTexto(s)
        .replace(/\bh([aeiou])/g, "$1")
        .replace(/(.)\1+/g, "$1")
        .replace(/\s+/g, "");
    const fLinea = fon(sinVineta);
    const clientesHit = (ctx.clientes ?? []).filter((c) => {
      const fn = fon(c.nombre);
      return fn.length >= 3 && fLinea.includes(fn);
    });
    const leadsHit = ctx.leads.filter((l) => {
      const fn = fon(l.empresa || l.nombre);
      return fn.length >= 3 && fLinea.includes(fn);
    });
    if (clientesHit.length === 1 && leadsHit.length === 0) {
      t.destino = "nuevo_proyecto";
      t.clientId = clientesHit[0]!.id;
      t.nuevoProyectoNombre = t.resumen.slice(0, 160);
      t.estado_despues = estado ?? "en_ejecucion";
      t.certeza = "baja";
      return t;
    }
    if (leadsHit.length === 1 && clientesHit.length === 0) {
      t.destino = "lead";
      t.leadId = leadsHit[0]!.id;
      t.certeza = "baja";
      return t;
    }
  }

  return t;
}

const ES_TITULO_ACTA = /^(?:resumen|decisiones|acordada|pr[oó]ximos pasos|detalles|registros de la reuni[oó]n|inventario y canales.*|proyectos y log[ií]stica.*|migraci[oó]n y sitio web)$/i;
const ES_RUIDO_MEET = /revisa las notas de gemini|c[oó]mo es la calidad de estas notas|qualtrics\.com|support\.google\.com\/meet/i;

/** Respaldo sin IA: separa listas por viñetas o actas e infiere proyecto/cliente, fecha, estado y próximo paso. */
export function tarjetasSinIa(texto: string, ctx: Contexto, hoy?: string): Tarjeta[] {
  const lineas = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lineas.length === 0) return [];

  const esActa =
    lineas.length >= 4 &&
    /\b(reuni[oó]n del|pr[oó]ximos pasos|detalles|resumen)\b/i.test(texto);

  let fechaActual: string | null = null;
  const items: { linea: string; fecha: string | null }[] = [];

  for (const linea of lineas) {
    if (esActa && (ES_TITULO_ACTA.test(linea.replace(/:$/, "")) || ES_RUIDO_MEET.test(linea))) {
      continue;
    }
    const f = hoy ? detectarFechaEncabezado(linea, hoy) : null;
    if (f && (linea.endsWith(":") || /^(?:dic|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|\d{1,2}\s+dic|reuni[oó]n)/i.test(linea) || (!/^[-•*]/.test(linea) && !linea.includes(".")))) {
      fechaActual = f;
      continue;
    }
    items.push({ linea, fecha: fechaActual });
  }

  if (items.length <= 1) {
    const unica = items[0]?.linea ?? texto.trim();
    return marcarDuplicados([tarjetaDesdeLinea(unica, ctx, items[0]?.fecha ?? fechaActual)], ctx);
  }

  const tarjetas = items.slice(0, MAX_TARJETAS).map((it) => tarjetaDesdeLinea(it.linea, ctx, it.fecha));
  if (esActa) {
    const conDestino = tarjetas.filter((x) => x.destino !== "sin_asignar");
    if (conDestino.length > 0) return marcarDuplicados(conDestino, ctx);
  }
  return marcarDuplicados(tarjetas, ctx);
}

/** Compatibilidad: devuelve la primera tarjeta determinista. */
export function tarjetaSinIa(texto: string, ctx: Contexto): Tarjeta {
  return tarjetasSinIa(texto, ctx)[0] ?? tarjetaBase(texto.trim().slice(0, 200), texto.trim().slice(0, 4000));
}

// ─────────────────────────── Guardado ───────────────────────────

const vacioANull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v ?? null);
const texto = (max: number, msg: string) => z.preprocess(vacioANull, z.string().trim().max(max, msg).nullable());
const fechaSchema = z.preprocess(vacioANull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha no es válida.").nullable());
const idSchema = z.preprocess(vacioANull, z.string().uuid("Identificador inválido.").nullable());

export const tarjetaGuardarSchema = z
  .object({
    clave: z.string().min(1).max(40),
    destino: z.enum(["proyecto", "lead", "nuevo_proyecto", "nuevo_lead", "sin_asignar"]),
    proyectoId: idSchema,
    leadId: idSchema,
    clientId: idSchema,
    nuevoClienteNombre: texto(200, "El nombre del cliente es muy largo."),
    nuevoProyectoNombre: texto(200, "El nombre del proyecto es muy largo."),
    nuevoLeadNombre: texto(200, "El nombre del lead es muy largo."),
    nuevoLeadEmpresa: texto(200, "La empresa es muy larga."),
    fecha: fechaSchema.optional().default(null),
    resumen: z.string().trim().min(1, "Falta el resumen.").max(500, "El resumen es muy largo (máx. 500)."),
    detalle: texto(4000, "El detalle es muy largo (máx. 4000)."),
    esperando_a: texto(200, "\"Esperando a\" es muy largo."),
    esperando_motivo: texto(500, "El motivo es muy largo."),
    proximo_paso: texto(500, "El próximo paso es muy largo."),
    proximo_paso_fecha: fechaSchema,
    estado_despues: z.preprocess(vacioANull, z.enum(ESTADOS_BITACORA).nullable()),
  })
  .superRefine((t, ctx) => {
    if (t.destino === "proyecto" && !t.proyectoId) ctx.addIssue({ code: "custom", message: "Elige el proyecto." });
    if (t.destino === "lead" && !t.leadId) ctx.addIssue({ code: "custom", message: "Elige el lead." });
    if (t.destino === "nuevo_proyecto") {
      if (!t.clientId && !t.nuevoClienteNombre) ctx.addIssue({ code: "custom", message: "Elige o escribe el cliente del nuevo proyecto." });
      if (!t.nuevoProyectoNombre) ctx.addIssue({ code: "custom", message: "Escribe el nombre del nuevo proyecto." });
    }
    if (t.destino === "nuevo_lead" && !t.nuevoLeadNombre) ctx.addIssue({ code: "custom", message: "Escribe el nombre del nuevo lead." });
    if (t.destino === "sin_asignar") ctx.addIssue({ code: "custom", message: "Elige a qué proyecto o lead corresponde." });
  });
export type TarjetaGuardar = z.infer<typeof tarjetaGuardarSchema>;

/** Texto de la nota que se agrega a la bitácora del lead. */
export function textoNotaLead(t: Pick<TarjetaGuardar, "resumen" | "detalle" | "esperando_a" | "esperando_motivo">): string {
  const partes = [t.resumen];
  if (t.detalle) partes.push(t.detalle);
  if (t.esperando_a || t.esperando_motivo) partes.push(`Esperando a: ${[t.esperando_a, t.esperando_motivo].filter(Boolean).join(" — ")}`);
  return partes.join("\n\n").slice(0, 5000);
}
