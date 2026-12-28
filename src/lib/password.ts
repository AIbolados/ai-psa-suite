/** Largo mínimo: debe coincidir con el mínimo configurado en Supabase Auth. */
export const MIN_PASSWORD = 7;

/** Devuelve el motivo del rechazo, o null si la clave cumple la política. */
export function motivoClaveInvalida(pw: string): string | null {
  if (pw.length < MIN_PASSWORD) return `Debe tener al menos ${MIN_PASSWORD} caracteres.`;
  if (pw.length > 72) return "Debe tener como máximo 72 caracteres.";
  if (!/[a-z]/.test(pw)) return "Debe incluir una minúscula.";
  if (!/[A-Z]/.test(pw)) return "Debe incluir una mayúscula.";
  if (!/[0-9]/.test(pw)) return "Debe incluir un número.";
  if (!/[^A-Za-z0-9]/.test(pw)) return "Debe incluir un signo (por ejemplo ! # $ %).";
  return null;
}
