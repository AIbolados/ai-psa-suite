import { describe, expect, it } from "vitest";
import { proyectoEditSchema, proyectoNuevoSchema, seguimientoSchema } from "./proyecto";

const ID = "6f1c1c1e-1b1b-4b1b-8b1b-1b1b1b1b1b1b";

describe("proyectoNuevoSchema", () => {
  it("convierte el neto con puntos y deja opcionales en null", () => {
    const r = proyectoNuevoSchema.parse({ client_id: ID, nombre: " Obra ", tipo_servicio: "otro", prioridad: "media", valor_neto: "1.234.567", responsable_id: "" });
    expect(r).toMatchObject({ nombre: "Obra", valor_neto: 1234567, responsable_id: null, cotizacion_nro: null });
  });
  it("rechaza neto inválido y catálogo con mayúsculas", () => {
    const base = { client_id: ID, nombre: "x", tipo_servicio: "otro", prioridad: "media" };
    expect(proyectoNuevoSchema.safeParse({ ...base, valor_neto: "12,5" }).success).toBe(false);
    expect(proyectoNuevoSchema.safeParse({ ...base, prioridad: "Media" }).success).toBe(false);
  });
});

describe("proyectoEditSchema", () => {
  const base = { id: ID, nombre: "x", tipo_servicio: "otro", prioridad: "media", plazo_oc_dias: "60", estado_ejecucion: "pendiente" };
  it("acepta overrides vacíos como null y exige plazo positivo", () => {
    expect(proyectoEditSchema.parse({ ...base, override_oc: "" }).override_oc).toBeNull();
    expect(proyectoEditSchema.parse({ ...base, override_oc: "na" }).override_oc).toBe("na");
    expect(proyectoEditSchema.safeParse({ ...base, plazo_oc_dias: "0" }).success).toBe(false);
    expect(proyectoEditSchema.safeParse({ ...base, estado_ejecucion: "otro" }).success).toBe(false);
  });
});

describe("seguimientoSchema", () => {
  it("exige resumen y normaliza pendientes vacíos", () => {
    expect(seguimientoSchema.safeParse({ project_id: ID, resumen: "  " }).success).toBe(false);
    const r = seguimientoSchema.parse({ project_id: ID, resumen: "Visita", estado_despues: "", proximo_paso_fecha: "" });
    expect(r).toMatchObject({ estado_despues: null, proximo_paso_fecha: null, esperando_a: null });
  });
});
