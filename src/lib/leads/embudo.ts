import { esEtapaAbierta } from "./schemas";

/**
 * Flujo principal del botón "Avanzar" (como el hub MLP-Leads).
 * No llega a "ganado": ganar exige convertir el lead en cliente desde su ficha.
 * "sin_respuesta" y "descartado" se reactivan volviendo a trabajar el lead.
 */
const FLUJO_AVANCE: Readonly<Record<string, string>> = {
  nuevo: "contactado",
  contactado: "reunion",
  reunion: "en_espera",
  sin_respuesta: "contactado",
  descartado: "nuevo",
};

/** Etapa siguiente para el botón "Avanzar", o null si no aplica o no existe en el catálogo. */
export function siguienteEtapa(actual: string, codigosCatalogo: readonly string[]): string | null {
  const sig = FLUJO_AVANCE[actual];
  return sig && codigosCatalogo.includes(sig) ? sig : null;
}

/** Texto del botón según el movimiento (avanzar o reactivar). */
export function textoAvance(actual: string): string {
  return esEtapaAbierta(actual) && actual !== "sin_respuesta" ? "Avanzar" : "Reactivar";
}

const MAX_RESUMEN = 180;

/** Resumen corto para la tarjeta: resumen de IA/manual → consulta original → asunto. */
export function resumenTarjeta(l: { resumen?: string | null; mensaje?: string | null; asunto?: string | null }): string {
  const texto = [l.resumen, l.mensaje, l.asunto].map((t) => t?.replace(/\s+/g, " ").trim() ?? "").find((t) => t.length > 0) ?? "";
  return texto.length > MAX_RESUMEN ? `${texto.slice(0, MAX_RESUMEN - 1).trimEnd()}…` : texto;
}

/** Días completos desde una fecha ISO (null si no hay fecha o es inválida). */
export function diasDesde(iso: string | null | undefined, ahora = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((ahora - t) / 86_400_000));
}
