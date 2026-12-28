export type Tone = "ok" | "info" | "warn" | "bad" | "neutral";

export type StatusRow = { grupo: string; codigo: string; etiqueta: string; tono: string; orden: number };

export type StatusIndex = {
  label(grupo: string, codigo: string | null | undefined): string;
  tone(grupo: string, codigo: string | null | undefined): Tone;
  /** Filas del grupo ordenadas por `orden`. */
  list(grupo: string): StatusRow[];
};

const TONES: readonly Tone[] = ["ok", "info", "warn", "bad", "neutral"];

/** Índice de status_catalog: las etiquetas y colores salen siempre de la BD, nunca del código. */
export function buildStatusIndex(rows: StatusRow[]): StatusIndex {
  const byKey = new Map(rows.map((r) => [`${r.grupo}:${r.codigo}`, r]));
  return {
    label: (grupo, codigo) => (codigo ? (byKey.get(`${grupo}:${codigo}`)?.etiqueta ?? codigo) : "—"),
    tone: (grupo, codigo) => {
      const tono = codigo ? byKey.get(`${grupo}:${codigo}`)?.tono : undefined;
      return (TONES as readonly string[]).includes(tono ?? "") ? (tono as Tone) : "neutral";
    },
    list: (grupo) => rows.filter((r) => r.grupo === grupo).sort((a, b) => a.orden - b.orden),
  };
}
