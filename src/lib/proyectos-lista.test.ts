import { describe, expect, it } from "vitest";
import { filtrarProyectos, ordenarProyectos, type FilaProyecto } from "./proyectos-lista";

const f = (o: Partial<FilaProyecto>): FilaProyecto => ({
  id: "1", codigo: "GT-2026-001", nombre: "Cableado", anio: 2026, client_id: "c1", cliente_nombre: "A",
  estado_general: "en_ejecucion", prioridad: "media", responsable_id: "u1", responsable_nombre: "Ana",
  esperando_a: null, proximo_paso: null, proximo_paso_fecha: null, proximo_paso_vencido: false,
  ultimo_seguimiento: null, ultima_actividad: "2026-10-01T00:00:00Z", valor_total: 100, ...o,
});

describe("proyectos-lista", () => {
  const rows = [f({}), f({ id: "2", codigo: "GT-2025-009", nombre: "Fibra", anio: 2025, proximo_paso_vencido: true, prioridad: "urgente" })];
  it("filtra por texto en código o nombre sin distinguir mayúsculas", () => {
    expect(filtrarProyectos(rows, { q: "fibra" }).map((r) => r.id)).toEqual(["2"]);
    expect(filtrarProyectos(rows, { q: "2026-001" }).map((r) => r.id)).toEqual(["1"]);
  });
  it("combina filtros y pasos vencidos", () => {
    expect(filtrarProyectos(rows, { vencidos: true })).toHaveLength(1);
    expect(filtrarProyectos(rows, { anio: 2026, estado: "pagado" })).toHaveLength(0);
  });
  it("ordena por prioridad y luego por actividad reciente", () => {
    const orden = new Map([["urgente", 1], ["media", 3]]);
    const mas = f({ id: "3", ultima_actividad: "2026-10-20T00:00:00Z" });
    expect(ordenarProyectos([...rows, mas], orden).map((r) => r.id)).toEqual(["2", "3", "1"]);
  });
});
