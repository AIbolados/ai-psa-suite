import type { Database } from "@/lib/database.types";

export type DashProject = Pick<
  Database["public"]["Views"]["v_projects"]["Row"],
  | "id" | "codigo" | "nombre" | "anio" | "client_id" | "cliente_nombre" | "estado_general" | "estado_ejecucion"
  | "valor_total" | "monto_por_cobrar" | "proximo_paso" | "proximo_paso_fecha" | "proximo_paso_vencido"
  | "esperando_a" | "est_oc" | "ultima_actividad" | "hoy"
>;

export type DashFilters = { anio?: number; clienteId?: string };

export const MAX_ACCIONES = 20;
/** Días sin actividad para considerar que un cobro está estancado. */
export const DIAS_COBRO_ESTANCADO = 30;

export type AccionKey = "vencidos" | "ejecutado_sin_oc" | "oc_rechazo" | "falta_probe" | "listos" | "cobro_estancado";
export type Accion = { key: AccionKey; titulo: string; total: number; items: DashProject[] };

const monto = (n: number | null) => n ?? 0;

export function filtrar(rows: DashProject[], f: DashFilters): DashProject[] {
  return rows.filter((r) => (f.anio === undefined || r.anio === f.anio) && (!f.clienteId || r.client_id === f.clienteId));
}

/** Días enteros entre una fecha "AAAA-MM-DD" (hoy en la zona de la app) y un timestamp. */
function diasDesde(hoy: string | null, ts: string | null): number {
  if (!hoy || !ts) return 0;
  const a = Date.parse(`${hoy}T00:00:00Z`);
  const b = Date.parse(`${ts.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.floor((a - b) / 86_400_000);
}

export function resumir(rows: DashProject[]) {
  const sum = (pred: (r: DashProject) => boolean, val: (r: DashProject) => number) =>
    rows.filter(pred).reduce((acc, r) => acc + val(r), 0);
  const listos = rows.filter((r) => r.estado_general === "listo_para_facturar");
  return {
    proyectos: rows.length,
    cartera: sum(() => true, (r) => monto(r.valor_total)),
    porCobrar: sum(() => true, (r) => monto(r.monto_por_cobrar)),
    pagado: sum((r) => r.estado_general === "pagado", (r) => monto(r.valor_total)),
    listos: { cantidad: listos.length, monto: listos.reduce((a, r) => a + monto(r.valor_total), 0) },
  };
}

/** Cantidad por Estado General, ordenada según `orden` (códigos del catálogo) y sin estados vacíos. */
export function contarPorEstado(rows: DashProject[], orden: string[]) {
  const conteo = new Map<string, number>();
  for (const r of rows) if (r.estado_general) conteo.set(r.estado_general, (conteo.get(r.estado_general) ?? 0) + 1);
  const conocidos = orden.filter((c) => conteo.has(c)).map((codigo) => ({ codigo, cantidad: conteo.get(codigo)! }));
  const extra = [...conteo].filter(([c]) => !orden.includes(c)).map(([codigo, cantidad]) => ({ codigo, cantidad }));
  return [...conocidos, ...extra];
}

export function resumenPorCliente(rows: DashProject[]) {
  const map = new Map<string, { clienteId: string; nombre: string; proyectos: number; valorTotal: number; porCobrar: number; vencidos: number }>();
  for (const r of rows) {
    if (!r.client_id) continue;
    const c = map.get(r.client_id) ?? { clienteId: r.client_id, nombre: r.cliente_nombre ?? "—", proyectos: 0, valorTotal: 0, porCobrar: 0, vencidos: 0 };
    c.proyectos += 1;
    c.valorTotal += monto(r.valor_total);
    c.porCobrar += monto(r.monto_por_cobrar);
    if (r.proximo_paso_vencido) c.vencidos += 1;
    map.set(r.client_id, c);
  }
  return [...map.values()].sort((a, b) => b.valorTotal - a.valorTotal || a.nombre.localeCompare(b.nombre, "es"));
}

export function requierenAccion(rows: DashProject[]): Accion[] {
  const defs: { key: AccionKey; titulo: string; pred: (r: DashProject) => boolean }[] = [
    { key: "vencidos", titulo: "Pasos vencidos", pred: (r) => r.proximo_paso_vencido === true },
    {
      key: "ejecutado_sin_oc",
      titulo: "Ejecutado sin OC (Persecución 1)",
      pred: (r) =>
        r.estado_ejecucion === "ejecutado" &&
        r.est_oc === "pendiente" &&
        r.estado_general !== "pagado" &&
        r.estado_general !== "facturado_por_cobrar",
    },
    { key: "oc_rechazo", titulo: "OC en rechazo", pred: (r) => r.est_oc === "rechazo" },
    { key: "falta_probe", titulo: "Falta PROBE (Persecución 2)", pred: (r) => r.estado_general === "falta_probe" },
    { key: "listos", titulo: "Listos para facturar", pred: (r) => r.estado_general === "listo_para_facturar" },
    {
      key: "cobro_estancado",
      titulo: `Por cobrar con más de ${DIAS_COBRO_ESTANCADO} días sin actividad`,
      pred: (r) => r.estado_general === "facturado_por_cobrar" && diasDesde(r.hoy, r.ultima_actividad) > DIAS_COBRO_ESTANCADO,
    },
  ];
  return defs
    .map(({ key, titulo, pred }) => {
      const todos = rows.filter(pred);
      return { key, titulo, total: todos.length, items: todos.slice(0, MAX_ACCIONES) };
    })
    .filter((a) => a.total > 0);
}
