"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { todayISO } from "@/lib/format";
import { mensajeError } from "@/lib/parse";
import { cargarContexto, interpretar } from "@/lib/bitacora/servidor";
import {
  MAX_TARJETAS,
  MAX_TEXTO,
  esTextoSimilar,
  normalizarTexto,
  tarjetaGuardarSchema,
  textoNotaLead,
  type Tarjeta,
  type TarjetaGuardar,
} from "@/lib/bitacora/nucleo";

const SIN_PERMISO = "No tienes permiso para registrar en la bitácora.";

export type ResultadoInterpretar = { tarjetas: Tarjeta[]; conIa: boolean; modelo?: string; aviso?: string } | { error: string };

export async function interpretarBitacora(texto: unknown): Promise<ResultadoInterpretar> {
  const s = await getSessionProfile();
  if (!s.canWrite) return { error: SIN_PERMISO };
  const p = z
    .string()
    .trim()
    .min(3, "Cuenta qué hiciste antes de ordenar.")
    .max(MAX_TEXTO, `El texto es muy largo (máx. ${MAX_TEXTO} caracteres): divídelo en dos.`)
    .safeParse(texto);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Texto inválido." };

  try {
    const { settings } = await getCatalogs();
    const ctx = await cargarContexto(s.supabase);
    return await interpretar(p.data, ctx, todayISO(settings.timezone));
  } catch {
    return { error: "No se pudo leer la información del ERP. Intenta de nuevo." };
  }
}

export type ResultadoTarjeta = { clave: string; ok: boolean; error?: string; aviso?: string };

/** error = no se guardó (se puede reintentar); aviso = se guardó lo principal pero algo secundario falló. */
type Salida = { error?: string; aviso?: string };
export type ResultadoGuardar = { resultados: ResultadoTarjeta[] } | { error: string };

type Sesion = Awaited<ReturnType<typeof getSessionProfile>>;

async function guardarProyecto(s: Sesion, t: TarjetaGuardar): Promise<Salida> {
  const desde = new Date(Date.now() - 45 * 24 * 3600 * 1000).toISOString();
  const { data: recientes } = await s.supabase
    .from("project_updates")
    .select("fecha, resumen")
    .eq("project_id", t.proyectoId!)
    .gte("fecha", desde)
    .order("fecha", { ascending: false })
    .limit(30);

  const dup = (recientes ?? []).find((r) => esTextoSimilar(t.resumen, r.resumen));
  if (dup) {
    const fechaTxt = dup.fecha.slice(0, 10).split("-").reverse().join("-");
    return { error: `Ya estaba registrado (${fechaTxt}): «${dup.resumen}». Quita esta tarjeta o edita el resumen.` };
  }

  // El trigger copia estado y pendientes al proyecto (por eso la tarjeta trae los pendientes vigentes).
  const { error } = await s.supabase.from("project_updates").insert({
    project_id: t.proyectoId!,
    ...(t.fecha ? { fecha: `${t.fecha}T15:00:00Z` } : {}),
    resumen: t.resumen,
    detalle: t.detalle,
    estado_despues: t.estado_despues,
    esperando_a: t.esperando_a,
    esperando_motivo: t.esperando_motivo,
    proximo_paso: t.proximo_paso,
    proximo_paso_fecha: t.proximo_paso_fecha,
    created_by: s.profile.id,
  });
  return error ? { error: mensajeError(error.code) } : {};
}

async function buscarClienteExistente(s: Sesion, t: TarjetaGuardar): Promise<string | null> {
  if (t.clientId) return t.clientId;
  const nombre = t.nuevoClienteNombre!.trim();
  const escaped = nombre.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data } = await s.supabase
    .from("clients")
    .select("id")
    .ilike("nombre", escaped)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

async function resolverOCrearCliente(s: Sesion, t: TarjetaGuardar): Promise<{ id?: string; error?: string }> {
  const existenteId = await buscarClienteExistente(s, t);
  if (existenteId) return { id: existenteId };

  const nombre = t.nuevoClienteNombre!.trim();
  const escaped = nombre.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: creado, error } = await s.supabase.from("clients").insert({ nombre }).select("id").single();
  if (creado?.id) return { id: creado.id };
  if (error?.code === "23505") {
    const { data: retry } = await s.supabase
      .from("clients")
      .select("id")
      .ilike("nombre", escaped)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    if (retry?.id) return { id: retry.id };
  }
  return { error: mensajeError(error?.code) };
}

async function guardarNuevoProyecto(s: Sesion, t: TarjetaGuardar): Promise<Salida> {
  const existenteClientId = await buscarClienteExistente(s, t);
  if (existenteClientId) {
    const { data: proys } = await s.supabase
      .from("projects")
      .select("id, codigo, nombre")
      .eq("client_id", existenteClientId)
      .is("deleted_at", null)
      .limit(100);
    const nomNuevo = normalizarTexto(t.nuevoProyectoNombre!);
    const dupProy = (proys ?? []).find(
      (p) => esTextoSimilar(p.nombre, nomNuevo) || (nomNuevo.length >= 5 && normalizarTexto(p.nombre).includes(nomNuevo)),
    );
    if (dupProy) {
      return { error: `Ya existe el proyecto ${dupProy.codigo} (${dupProy.nombre}) para este cliente. Selecciónalo arriba.` };
    }
  }

  const cliente = await resolverOCrearCliente(s, t);
  if (!cliente.id) return { error: cliente.error ?? "No se pudo asociar el cliente." };

  const { data: proy, error: errProy } = await s.supabase
    .from("projects")
    .insert({
      client_id: cliente.id,
      nombre: t.nuevoProyectoNombre!,
      estado_ejecucion: t.estado_despues ?? "en_ejecucion",
      created_by: s.profile.id,
    } as never)
    .select("id")
    .single();
  if (errProy || !proy) return { error: mensajeError(errProy?.code) };

  const upd = await guardarProyecto(s, { ...t, destino: "proyecto", proyectoId: proy.id });
  return upd.error ? { aviso: `Proyecto creado, pero no se guardó el seguimiento (${upd.error}).` } : {};
}

async function notaLead(s: Sesion, leadId: string, t: TarjetaGuardar) {
  return s.supabase.from("lead_events").insert({
    lead_id: leadId,
    tipo: "nota",
    detalle: { texto: textoNotaLead(t), origen: "bitacora" },
    actor_id: s.profile.id,
  });
}

async function guardarLead(s: Sesion, t: TarjetaGuardar): Promise<Salida> {
  const leadId = t.leadId!;
  const { data: notasPrevias } = await s.supabase
    .from("lead_events")
    .select("detalle")
    .eq("lead_id", leadId)
    .eq("tipo", "nota")
    .order("created_at", { ascending: false })
    .limit(30);

  const dup = (notasPrevias ?? []).find((n) => {
    const det = n.detalle as { texto?: unknown } | null;
    const prev = typeof det?.texto === "string" ? (det.texto.split("\n")[0] ?? det.texto) : "";
    return prev && esTextoSimilar(t.resumen, prev);
  });
  if (dup) {
    return { error: "Esta nota ya estaba registrada en el historial de este lead. Quita esta tarjeta o edita el resumen." };
  }

  const nota = await notaLead(s, leadId, t);
  if (nota.error) return { error: mensajeError(nota.error.code) };
  const { error } = await s.supabase
    .from("leads")
    .update({ proximo_paso: t.proximo_paso, proximo_paso_fecha: t.proximo_paso_fecha })
    .eq("id", leadId)
    .is("deleted_at", null);
  return error ? { aviso: `La nota quedó guardada, pero no se actualizó el próximo paso (${mensajeError(error.code)}).` } : {};
}

async function guardarNuevoLead(s: Sesion, t: TarjetaGuardar): Promise<Salida> {
  const nom = normalizarTexto(t.nuevoLeadNombre!);
  const emp = normalizarTexto(t.nuevoLeadEmpresa ?? "");
  const { data: abiertos } = await s.supabase
    .from("leads")
    .select("id, nombre, empresa, etapa")
    .is("deleted_at", null)
    .not("etapa", "in", "(ganado,descartado)")
    .limit(300);

  const dupLead = (abiertos ?? []).find((l) => {
    const ln = normalizarTexto(l.nombre);
    const le = normalizarTexto(l.empresa ?? "");
    return ln === nom || (emp && (ln === emp || le === emp));
  });
  if (dupLead) {
    return { error: `Ya existe un lead abierto para «${dupLead.nombre}». Selecciónalo arriba en «Leads abiertos».` };
  }

  const { data, error } = await s.supabase
    .from("leads")
    .insert({
      nombre: t.nuevoLeadNombre!,
      empresa: t.nuevoLeadEmpresa,
      canal: "manual",
      servicio: "otro",
      resumen: t.resumen,
      mensaje: t.detalle,
      proximo_paso: t.proximo_paso,
      proximo_paso_fecha: t.proximo_paso_fecha,
      responsable_id: s.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) return { error: mensajeError(error?.code) };
  const nota = await notaLead(s, data.id, t);
  return nota.error ? { aviso: "El lead se creó, pero no se pudo agregar la nota." } : {};
}

/**
 * Guarda las tarjetas confirmadas. Cada una es independiente: si una falla, las demás se guardan y la
 * pantalla deja solo las que fallaron para corregir y reintentar (sin duplicar las ya guardadas).
 */
export async function guardarBitacora(entrada: unknown): Promise<ResultadoGuardar> {
  const s = await getSessionProfile();
  if (!s.canWrite) return { error: SIN_PERMISO };
  const lista = z.array(z.unknown()).min(1, "No hay nada que guardar.").max(MAX_TARJETAS, "Demasiadas tarjetas.").safeParse(entrada);
  if (!lista.success) return { error: lista.error.issues[0]?.message ?? "Datos inválidos." };

  const resultados: ResultadoTarjeta[] = [];
  for (const bruta of lista.data) {
    const p = tarjetaGuardarSchema.safeParse(bruta);
    const clave = typeof (bruta as { clave?: unknown })?.clave === "string" ? (bruta as { clave: string }).clave : "";
    if (!p.success) {
      resultados.push({ clave, ok: false, error: p.error.issues[0]?.message ?? "Datos inválidos." });
      continue;
    }
    const t = p.data;
    let r: Salida;
    try {
      if (t.destino === "proyecto") r = await guardarProyecto(s, t);
      else if (t.destino === "nuevo_proyecto") r = await guardarNuevoProyecto(s, t);
      else if (t.destino === "lead") r = await guardarLead(s, t);
      else r = await guardarNuevoLead(s, t);
    } catch {
      r = { error: "Error inesperado al guardar." };
    }
    resultados.push({ clave: t.clave, ok: !r.error, ...r });
  }

  if (resultados.some((r) => r.ok)) {
    revalidatePath("/");
    revalidatePath("/bitacora");
    revalidatePath("/proyectos");
    revalidatePath("/clientes");
    revalidatePath("/leads");
  }
  return { resultados };
}
