import { z } from "zod";

/** "" o solo espacios → null. Sirve para campos opcionales de formularios. */
export function emptyToNull(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? null : value;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false };

/** Monto entero en pesos: acepta "1234567", "1.234.567" y "$ 1.234". Vacío → null. */
export function parseCLP(input: string): Parsed<number | null> {
  const text = input.trim().replace(/^\$\s*/, "");
  if (text === "") return { ok: true, value: null };
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(text)) return { ok: false };
  const value = Number(text.replace(/\./g, ""));
  return Number.isSafeInteger(value) ? { ok: true, value } : { ok: false };
}

/** Número con coma o punto decimal (sin separador de miles), con tope de decimales. Vacío → null. */
export function parseDecimal(input: string, maxDecimals: number): Parsed<number | null> {
  const text = input.trim();
  if (text === "") return { ok: true, value: null };
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text);
  if (!match || (match[2]?.length ?? 0) > maxDecimals) return { ok: false };
  return { ok: true, value: Number(`${match[1]}.${match[2] ?? "0"}`) };
}

/** Campo de formulario en pesos → number | null, con mensaje de error en español. */
export const clpField = z.string().transform((raw, ctx) => {
  const parsed = parseCLP(raw);
  if (!parsed.ok) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Ingresa un monto entero válido (ej. 1.234.567)." });
    return z.NEVER;
  }
  return parsed.value;
});

/** Traduce códigos de error de Postgres a mensajes para el usuario. Nunca se muestra el mensaje crudo. */
export function mensajeError(code: string | undefined): string {
  switch (code) {
    case "23505":
      return "Ya existe un registro con ese valor.";
    case "23503":
      return "Referencia inválida (por ejemplo, una OC o factura de otro cliente).";
    case "23514":
      return "Un valor no cumple las reglas.";
    case "42501":
      return "No tienes permiso para esta acción.";
    default:
      return "No se pudo guardar. Inténtalo otra vez.";
  }
}
