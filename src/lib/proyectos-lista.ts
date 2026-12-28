import type { Database } from "@/lib/database.types";

export type FilaProyecto = Pick<
  Database["public"]["Views"]["v_projects"]["Row"],
  | "id" | "codigo" | "nombre" | "anio" | "client_id" | "cliente_nombre" | "estado_general" | "prioridad"
  | "responsable_id" | "responsable_nombre" | "esperando_a" | "proximo_paso" | "proximo_paso_fecha"
  | "proximo_paso_vencido" | "ultimo_seguimiento" | "ultima_actividad" | "valor_total"
>;

export type FiltrosProyecto = {
  anio?: number;
  cliente?: string;
  estado?: string;
  prioridad?: string;
  responsable?: string;
  q?: string;
  vencidos?: boolean;
};

export function filtrarProyectos(rows: FilaProyecto[], f: FiltrosProyecto): FilaProyecto[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (f.anio === undefined || r.anio === f.anio) &&
      (!f.cliente || r.client_id === f.cliente) &&
      (!f.estado || r.estado_general === f.estado) &&
      (!f.prioridad || r.prioridad === f.prioridad) &&
      (!f.responsable || r.responsable_id === f.responsable) &&
      (!f.vencidos || r.proximo_paso_vencido === true) &&
      (!q || (r.codigo ?? "").toLowerCase().includes(q) || (r.nombre ?? "").toLowerCase().includes(q)),
  );
}

/** Prioridad (según `orden` del catálogo, menor primero) y luego actividad más reciente. */
export function ordenarProyectos(rows: FilaProyecto[], ordenPrioridad: Map<string, number>): FilaProyecto[] {
  const peso = (p: string | null) => ordenPrioridad.get(p ?? "") ?? Number.MAX_SAFE_INTEGER;
  return [...rows].sort(
    (a, b) => peso(a.prioridad) - peso(b.prioridad) || (b.ultima_actividad ?? "").localeCompare(a.ultima_actividad ?? ""),
  );
}
