import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { buildStatusIndex, type StatusIndex } from "@/lib/status";

export type CatalogOption = { code: string; label: string; orden: number; activo: boolean };

export type Catalogs = {
  status: StatusIndex;
  serviceTypes: CatalogOption[];
  documentTypes: CatalogOption[];
  itemCategories: CatalogOption[];
  units: CatalogOption[];
  priorities: CatalogOption[];
  settings: { plazoOcDias: number; timezone: string; codigoPrefijo: string; moneda: string };
};

const SETTING_DEFAULTS = { plazo_oc_dias: 60, timezone: "America/Santiago", codigo_prefijo: "GT", moneda: "CLP" };

/** Catálogos y parámetros editables (una carga por request). Toda etiqueta de la UI sale de aquí. */
export const getCatalogs = cache(async (): Promise<Catalogs> => {
  const supabase = await createClient();
  const orden = { ascending: true } as const;
  const [status, serviceTypes, documentTypes, itemCategories, units, priorities, settings] = await Promise.all([
    supabase.from("status_catalog").select("grupo, codigo, etiqueta, tono, orden"),
    supabase.from("service_types").select("code, label, orden, activo").order("orden", orden),
    supabase.from("document_types").select("code, label, orden, activo").order("orden", orden),
    supabase.from("item_categories").select("code, label, orden, activo").order("orden", orden),
    supabase.from("units").select("code, label, orden, activo").order("orden", orden),
    supabase.from("priorities").select("code, label, orden, activo").order("orden", orden),
    supabase.from("app_settings").select("key, value"),
  ]);

  const failed = [status, serviceTypes, documentTypes, itemCategories, units, priorities, settings].find((r) => r.error);
  if (failed) throw new Error("No se pudieron cargar los catálogos.");

  const cfg: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const s of settings.data ?? []) cfg[s.key] = s.value;

  return {
    status: buildStatusIndex(status.data ?? []),
    serviceTypes: serviceTypes.data ?? [],
    documentTypes: documentTypes.data ?? [],
    itemCategories: itemCategories.data ?? [],
    units: units.data ?? [],
    priorities: priorities.data ?? [],
    settings: {
      plazoOcDias: Number(cfg.plazo_oc_dias),
      timezone: String(cfg.timezone),
      codigoPrefijo: String(cfg.codigo_prefijo),
      moneda: String(cfg.moneda),
    },
  };
});

/** Opciones para un <select>: solo activas, más el valor actual aunque esté inactivo. */
export function selectOptions(options: CatalogOption[], current?: string | null): CatalogOption[] {
  return options.filter((o) => o.activo || o.code === current);
}
