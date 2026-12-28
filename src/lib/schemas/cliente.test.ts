import { describe, expect, it } from "vitest";
import { clienteSchema, fechaOpcional } from "./cliente";

describe("clienteSchema", () => {
  it("normaliza vacíos a null y recorta", () => {
    const r = clienteSchema.parse({ nombre: "  Bechtel ", rut: "", contacto_email: "", notas: " " });
    expect(r).toMatchObject({ nombre: "Bechtel", rut: null, contacto_email: null, notas: null });
  });
  it("exige nombre y correo válido", () => {
    expect(clienteSchema.safeParse({ nombre: " " }).success).toBe(false);
    expect(clienteSchema.safeParse({ nombre: "A", contacto_email: "x" }).success).toBe(false);
  });
});

describe("fechaOpcional", () => {
  it("acepta fecha válida, vacío y rechaza inválidas", () => {
    expect(fechaOpcional.parse("2026-10-26")).toBe("2026-10-26");
    expect(fechaOpcional.parse("")).toBeNull();
    expect(fechaOpcional.safeParse("2026-13-40").success).toBe(false);
    expect(fechaOpcional.safeParse("26-10-2026").success).toBe(false);
  });
});
