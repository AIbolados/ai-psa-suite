import { describe, expect, it } from "vitest";
import { motivoClaveInvalida } from "./password";

describe("motivoClaveInvalida", () => {
  it("acepta una clave que cumple todo", () => {
    expect(motivoClaveInvalida("Gt#2026")).toBeNull();
  });
  it("rechaza cortas y las que faltan clases de caracteres", () => {
    expect(motivoClaveInvalida("Gt#20")).toMatch(/al menos/);
    expect(motivoClaveInvalida("GT#2026X")).toMatch(/minúscula/);
    expect(motivoClaveInvalida("gt#2026x")).toMatch(/mayúscula/);
    expect(motivoClaveInvalida("Gt#abcde")).toMatch(/número/);
    expect(motivoClaveInvalida("Gt2026ab")).toMatch(/signo/);
  });
  it("rechaza excesivamente largas", () => {
    expect(motivoClaveInvalida("Gt#1" + "a".repeat(80))).toMatch(/máximo/);
  });
});
