import { describe, expect, it } from "vitest";
import { contarPor, conversionPorClave, resumenUso, serieDiaria, tasaConversion } from "./analitica";

describe("analítica de leads", () => {
  it("contarPor ordena por total y luego alfabéticamente", () => {
    expect(contarPor([{ c: "b" }, { c: "a" }, { c: "a" }, { c: "c" }], (f) => f.c)).toEqual([
      { clave: "a", total: 2 }, { clave: "b", total: 1 }, { clave: "c", total: 1 },
    ]);
    expect(contarPor([], () => "x")).toEqual([]);
  });

  it("tasa de conversión: sin cerrados no hay tasa", () => {
    expect(tasaConversion([{ etapa: "nuevo" }])).toBeNull();
    expect(tasaConversion([{ etapa: "ganado" }, { etapa: "descartado" }, { etapa: "ganado" }, { etapa: "nuevo" }])).toBeCloseTo(2 / 3);
    expect(tasaConversion([])).toBeNull();
  });

  it("conversión por canal", () => {
    const r = conversionPorClave(
      [{ etapa: "ganado", canal: "web" }, { etapa: "descartado", canal: "web" }, { etapa: "nuevo", canal: "email" }],
      (f) => f.canal,
    );
    expect(r[0]).toEqual({ clave: "web", total: 2, conversion: 0.5 });
    expect(r[1]).toEqual({ clave: "email", total: 1, conversion: null });
  });

  it("serie diaria rellena con ceros, incluye hoy y respeta la zona horaria", () => {
    const ahora = new Date("2026-11-09T12:00:00Z");
    const s = serieDiaria(["2026-11-09T10:00:00Z", "2026-11-09T11:00:00Z", "2026-11-07T10:00:00Z", "basura"], 3, "America/Santiago", ahora);
    expect(s).toEqual([
      { dia: "2026-11-07", total: 1 },
      { dia: "2026-11-08", total: 0 },
      { dia: "2026-11-09", total: 2 },
    ]);
  });

  it("serie diaria: un instante de madrugada UTC cae en el día anterior en Chile", () => {
    const ahora = new Date("2026-11-09T12:00:00Z");
    const s = serieDiaria(["2026-11-09T02:00:00Z"], 2, "America/Santiago", ahora);
    expect(s.find((x) => x.total === 1)?.dia).toBe("2026-11-08");
  });

  it("resumen de uso de IA", () => {
    const r = resumenUso([
      { proveedor: "groq", modelo: "m", ok: true, tokens_entrada: 10, tokens_salida: 5, latencia_ms: 100 },
      { proveedor: "groq", modelo: "m", ok: false, tokens_entrada: 0, tokens_salida: 0, latencia_ms: null },
      { proveedor: "nim", modelo: "m", ok: true, tokens_entrada: 1, tokens_salida: 1, latencia_ms: 300 },
    ]);
    expect(r[0]).toEqual({ proveedor: "groq", llamadas: 2, exito: 0.5, tokens: 15, latenciaMedia: 100 });
    expect(r[1]?.proveedor).toBe("nim");
    expect(resumenUso([])).toEqual([]);
  });
});
