import { describe, expect, it } from "vitest";
import { describirEvento } from "./timeline";

const r = {
  etapa: (c?: string | null) => ({ nuevo: "Nuevo", contactado: "Contactado" })[c ?? ""] ?? (c ?? "—"),
  persona: (id?: string | null) => (id === "u1" ? "Ana" : "?"),
};

describe("describirEvento", () => {
  it("cambio de etapa usa las etiquetas del catálogo", () => {
    expect(describirEvento({ tipo: "etapa", detalle: { de: "nuevo", a: "contactado" }, actor: "usuario" }, r).texto).toBe("Nuevo → Contactado");
  });
  it("asignación con y sin responsable previo", () => {
    expect(describirEvento({ tipo: "asignado", detalle: { de: null, a: "u1" }, actor: "usuario" }, r).texto).toBe("Sin asignar → Ana");
  });
  it("nota devuelve el texto y tolera detalle inválido", () => {
    expect(describirEvento({ tipo: "nota", detalle: { texto: "Llamar el lunes" }, actor: "usuario" }, r).texto).toBe("Llamar el lunes");
    expect(describirEvento({ tipo: "nota", detalle: "basura", actor: "usuario" }, r).texto).toBeNull();
    expect(describirEvento({ tipo: "etapa", detalle: null, actor: "sistema" }, r).texto).toBe("— → —");
  });
  it("cambio lista los campos en español", () => {
    expect(describirEvento({ tipo: "cambio", detalle: { email: {}, score: {} }, actor: "usuario" }, r).texto).toBe("correo, puntaje");
  });
  it("convertido distingue cliente nuevo de enlazado", () => {
    expect(describirEvento({ tipo: "convertido", detalle: { cliente_creado: true }, actor: "usuario" }, r).titulo).toContain("creado");
    expect(describirEvento({ tipo: "convertido", detalle: { cliente_creado: false }, actor: "usuario" }, r).titulo).toContain("enlazado");
  });
  it("tipo desconocido no rompe", () => {
    expect(describirEvento({ tipo: "raro", detalle: {}, actor: "sistema" }, r).titulo).toBe("raro");
  });
});
