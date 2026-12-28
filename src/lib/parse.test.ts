import { describe, expect, it } from "vitest";
import { emptyToNull, mensajeError, parseCLP, parseDecimal } from "./parse";

describe("parseCLP", () => {
  it("acepta enteros con o sin puntos de miles y el signo $", () => {
    expect(parseCLP("1234567")).toEqual({ ok: true, value: 1234567 });
    expect(parseCLP("1.234.567")).toEqual({ ok: true, value: 1234567 });
    expect(parseCLP("$ 1.000")).toEqual({ ok: true, value: 1000 });
    expect(parseCLP("0")).toEqual({ ok: true, value: 0 });
  });
  it("vacío es null", () => {
    expect(parseCLP("")).toEqual({ ok: true, value: null });
    expect(parseCLP("   ")).toEqual({ ok: true, value: null });
  });
  it("rechaza negativos, decimales y puntos mal puestos", () => {
    for (const malo of ["-5", "12,5", "12.5", "1.23", "1.2345", "abc", "1 000"]) {
      expect(parseCLP(malo)).toEqual({ ok: false });
    }
  });
});

describe("parseDecimal", () => {
  it("acepta coma o punto y respeta el tope de decimales", () => {
    expect(parseDecimal("12,5", 3)).toEqual({ ok: true, value: 12.5 });
    expect(parseDecimal("12.125", 3)).toEqual({ ok: true, value: 12.125 });
    expect(parseDecimal("7", 2)).toEqual({ ok: true, value: 7 });
    expect(parseDecimal("1,234", 2)).toEqual({ ok: false });
    expect(parseDecimal("-1", 2)).toEqual({ ok: false });
    expect(parseDecimal("", 2)).toEqual({ ok: true, value: null });
  });
});

describe("emptyToNull y mensajeError", () => {
  it("convierte vacíos y deja pasar el resto", () => {
    expect(emptyToNull("  ")).toBeNull();
    expect(emptyToNull("x")).toBe("x");
    expect(emptyToNull(5)).toBe(5);
  });
  it("traduce códigos conocidos y oculta los desconocidos", () => {
    expect(mensajeError("23505")).toMatch(/Ya existe/);
    expect(mensajeError("42501")).toMatch(/permiso/);
    expect(mensajeError("XX000")).toMatch(/No se pudo guardar/);
    expect(mensajeError(undefined)).toMatch(/No se pudo guardar/);
  });
});
