// Agregaciones puras para la analítica de leads (sin acceso a datos: reciben filas ya leídas).

export type LeadFila = { created_at: string; etapa: string; canal: string; servicio: string; score: number };
export type UsoFila = { proveedor: string; modelo: string; ok: boolean; tokens_entrada: number; tokens_salida: number; latencia_ms: number | null };

export function contarPor<T>(filas: T[], clave: (f: T) => string): { clave: string; total: number }[] {
  const mapa = new Map<string, number>();
  for (const f of filas) mapa.set(clave(f), (mapa.get(clave(f)) ?? 0) + 1);
  return [...mapa.entries()].map(([k, total]) => ({ clave: k, total })).sort((a, b) => b.total - a.total || a.clave.localeCompare(b.clave));
}

/** Conversión = ganados / (ganados + descartados). Sin cerrados → null (no hay base para medirla). */
export function tasaConversion(filas: { etapa: string }[]): number | null {
  const ganados = filas.filter((f) => f.etapa === "ganado").length;
  const descartados = filas.filter((f) => f.etapa === "descartado").length;
  return ganados + descartados === 0 ? null : ganados / (ganados + descartados);
}

export function conversionPorClave<T extends { etapa: string }>(filas: T[], clave: (f: T) => string) {
  const grupos = new Map<string, T[]>();
  for (const f of filas) grupos.set(clave(f), [...(grupos.get(clave(f)) ?? []), f]);
  return [...grupos.entries()]
    .map(([k, g]) => ({ clave: k, total: g.length, conversion: tasaConversion(g) }))
    .sort((a, b) => b.total - a.total || a.clave.localeCompare(b.clave));
}

/** Serie de los últimos `dias` días (incluye hoy) en la zona dada, con ceros donde no hubo leads. */
export function serieDiaria(fechas: string[], dias: number, timeZone: string, ahora: Date = new Date()): { dia: string; total: number }[] {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const cuenta = new Map<string, number>();
  for (const f of fechas) {
    const d = new Date(f);
    if (Number.isNaN(d.getTime())) continue;
    const k = fmt.format(d);
    cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  }
  const salida: { dia: string; total: number }[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const k = fmt.format(new Date(ahora.getTime() - i * 24 * 3600 * 1000));
    salida.push({ dia: k, total: cuenta.get(k) ?? 0 });
  }
  return salida;
}

export function resumenUso(filas: UsoFila[]) {
  const grupos = new Map<string, UsoFila[]>();
  for (const f of filas) grupos.set(f.proveedor, [...(grupos.get(f.proveedor) ?? []), f]);
  return [...grupos.entries()]
    .map(([proveedor, g]) => {
      const lat = g.map((x) => x.latencia_ms).filter((x): x is number => x !== null);
      return {
        proveedor,
        llamadas: g.length,
        exito: g.filter((x) => x.ok).length / g.length,
        tokens: g.reduce((s, x) => s + x.tokens_entrada + x.tokens_salida, 0),
        latenciaMedia: lat.length > 0 ? Math.round(lat.reduce((s, x) => s + x, 0) / lat.length) : null,
      };
    })
    .sort((a, b) => b.llamadas - a.llamadas || a.proveedor.localeCompare(b.proveedor));
}
