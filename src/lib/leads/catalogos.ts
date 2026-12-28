import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Tone } from "@/lib/status";

export type Canal = { code: string; label: string; orden: number; activo: boolean };

/** Canales de entrada editables (tabla lead_channels). Una consulta por request. */
export const getCanales = cache(async (): Promise<Canal[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("lead_channels").select("code, label, orden, activo").order("orden");
  if (error) throw new Error("No se pudieron cargar los canales.");
  return data ?? [];
});

/** Tono del puntaje: alto = oportunidad caliente. */
export function toneScore(score: number): Tone {
  if (score >= 70) return "ok";
  if (score >= 45) return "info";
  if (score >= 25) return "warn";
  return "neutral";
}

/** Etiqueta de un código dentro de un catálogo (si el código ya no existe, se muestra tal cual). */
export function etiqueta(lista: { code: string; label: string }[], code: string | null | undefined): string {
  if (!code) return "—";
  return lista.find((x) => x.code === code)?.label ?? code;
}
