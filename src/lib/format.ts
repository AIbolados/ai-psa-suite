const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Monto en pesos. La moneda viene de app_settings.moneda (por defecto CLP). */
export function formatCLP(value: number | null | undefined, currency = "CLP"): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("es-CL", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

/** Columna `date` ("AAAA-MM-DD") → "DD-MM-AAAA". Se parte el texto: `new Date` corre la fecha un día en Chile. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const match = DATE_ONLY.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : "—";
}

/** Columna `timestamptz` → fecha y hora en la zona de app_settings.timezone. */
export function formatDateTime(value: string | null | undefined, timeZone = "America/Santiago"): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-CL", { timeZone, dateStyle: "short", timeStyle: "short" }).format(date);
}

/** Fecha de hoy ("AAAA-MM-DD") en la zona indicada, para valores por defecto de formularios. */
export function todayISO(timeZone = "America/Santiago"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
