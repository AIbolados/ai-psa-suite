import { describe, expect, it } from "vitest";
import { avanceSchema, etapaNuevaSchema, itemEditSchema, itemNuevoSchema } from "./etapa";

const ID = "6f1c1c1e-1b1b-4b1b-8b1b-1b1b1b1b1b1b";

describe("avanceSchema", () => {
  const base = { id: ID, project_id: ID };
  it("acepta enteros 0–100 con o sin %", () => {
    expect(avanceSchema.parse({ ...base, avance_pct: "50" }).avance_pct).toBe(50);
    expect(avanceSchema.parse({ ...base, avance_pct: " 75 % " }).avance_pct).toBe(75);
    expect(avanceSchema.parse({ ...base, avance_pct: "0" }).avance_pct).toBe(0);
    expect(avanceSchema.parse({ ...base, avance_pct: "100" }).avance_pct).toBe(100);
  });
  it("rechaza fuera de rango, decimales, negativos y vacío", () => {
    for (const v of ["101", "999", "-1", "12,5", "12.5", "", "abc"]) {
      expect(avanceSchema.safeParse({ ...base, avance_pct: v }).success, v).toBe(false);
    }
  });
});

describe("etapas e ítems", () => {
  it("exige nombre no vacío y recorta espacios", () => {
    expect(etapaNuevaSchema.safeParse({ project_id: ID, nombre: "  " }).success).toBe(false);
    expect(etapaNuevaSchema.parse({ project_id: ID, nombre: " Rack " }).nombre).toBe("Rack");
  });
  it("phase_id vacío o ausente = sin etapa; uuid inválido se rechaza", () => {
    expect(itemNuevoSchema.parse({ project_id: ID, descripcion: "Ducto", phase_id: "" }).phase_id).toBeNull();
    expect(itemNuevoSchema.parse({ project_id: ID, descripcion: "Ducto" }).phase_id).toBeNull();
    expect(itemEditSchema.parse({ id: ID, project_id: ID, descripcion: "x", phase_id: ID }).phase_id).toBe(ID);
    expect(itemNuevoSchema.safeParse({ project_id: ID, descripcion: "x", phase_id: "no-uuid" }).success).toBe(false);
  });
});
