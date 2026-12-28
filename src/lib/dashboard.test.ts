import { describe, expect, it } from "vitest";
import { contarPorEstado, filtrar, MAX_ACCIONES, requierenAccion, resumenPorCliente, resumir, type DashProject } from "./dashboard";

const p = (o: Partial<DashProject>): DashProject => ({
  id: "i", codigo: "GT-2026-001", nombre: "N", anio: 2026, client_id: "c1", cliente_nombre: "A",
  estado_general: "en_ejecucion", estado_ejecucion: "en_ejecucion",
  valor_total: 1000, monto_por_cobrar: 0, proximo_paso: null, proximo_paso_fecha: null, proximo_paso_vencido: false,
  esperando_a: null, est_oc: "ok", ultima_actividad: "2026-10-01T10:00:00Z", hoy: "2026-10-26", ...o,
});

describe("dashboard", () => {
  const rows = [
    p({ id: "1", valor_total: 1000 }),
    p({ id: "2", estado_general: "pagado", valor_total: 500 }),
    p({ id: "3", estado_general: "facturado_por_cobrar", valor_total: 700, monto_por_cobrar: 700, client_id: "c2", cliente_nombre: "B", anio: 2025, ultima_actividad: "2026-09-01T00:00:00Z" }),
    p({ id: "4", estado_general: "listo_para_facturar", valor_total: null, proximo_paso_vencido: true }),
  ];

  it("filtra por año y cliente", () => {
    expect(filtrar(rows, { anio: 2025 }).map((r) => r.id)).toEqual(["3"]);
    expect(filtrar(rows, { clienteId: "c1" })).toHaveLength(3);
    expect(filtrar(rows, {})).toHaveLength(4);
  });

  it("suma KPIs tratando nulos como 0", () => {
    const r = resumir(rows);
    expect(r).toMatchObject({ proyectos: 4, cartera: 2200, porCobrar: 700, pagado: 500, listos: { cantidad: 1, monto: 0 } });
  });

  it("cuenta por estado respetando el orden del catálogo", () => {
    const c = contarPorEstado(rows, ["pagado", "en_ejecucion", "x"]);
    expect(c.map((e) => e.codigo)).toEqual(["pagado", "en_ejecucion", "facturado_por_cobrar", "listo_para_facturar"]);
  });

  it("agrupa por cliente ordenado por valor", () => {
    const c = resumenPorCliente(rows);
    expect(c.map((x) => x.clienteId)).toEqual(["c1", "c2"]);
    expect(c[0]).toMatchObject({ proyectos: 3, valorTotal: 1500, vencidos: 1 });
  });

  it("detecta acciones y cobros estancados (>30 días)", () => {
    const a = requierenAccion(rows);
    expect(a.map((x) => x.key)).toEqual(["vencidos", "listos", "cobro_estancado"]);
    const fresco = requierenAccion([p({ estado_general: "facturado_por_cobrar", ultima_actividad: "2026-10-20T00:00:00Z" })]);
    expect(fresco).toEqual([]);
  });

  it("limita cada lista pero informa el total", () => {
    const muchos = Array.from({ length: 30 }, (_, i) => p({ id: String(i), proximo_paso_vencido: true }));
    const v = requierenAccion(muchos)[0]!;
    expect(v.items).toHaveLength(MAX_ACCIONES);
    expect(v.total).toBe(30);
  });

  it("detecta trabajos ejecutados sin OC (Persecución 1) y falta de PROBE (Persecución 2)", () => {
    const urgencia = p({ id: "u1", estado_ejecucion: "ejecutado", est_oc: "pendiente", estado_general: "completar_documentacion" });
    const probePendiente = p({ id: "u2", estado_ejecucion: "ejecutado", est_oc: "ok", estado_general: "falta_probe" });
    const a = requierenAccion([urgencia, probePendiente]);
    expect(a.map((x) => x.key)).toEqual(["ejecutado_sin_oc", "falta_probe"]);
  });
});
