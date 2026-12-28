import { describe, expect, it } from "vitest";
import { diasDesde, resumenTarjeta, siguienteEtapa, textoAvance } from "./embudo";

const CATALOGO = ["nuevo", "contactado", "en_espera", "reunion", "sin_respuesta", "ganado", "descartado"];

describe("siguienteEtapa", () => {
  it("sigue el flujo principal sin llegar a ganado", () => {
    expect(siguienteEtapa("nuevo", CATALOGO)).toBe("contactado");
    expect(siguienteEtapa("contactado", CATALOGO)).toBe("reunion");
    expect(siguienteEtapa("reunion", CATALOGO)).toBe("en_espera");
    expect(siguienteEtapa("en_espera", CATALOGO)).toBeNull();
    expect(siguienteEtapa("ganado", CATALOGO)).toBeNull();
  });
  it("reactiva sin respuesta y descartados", () => {
    expect(siguienteEtapa("sin_respuesta", CATALOGO)).toBe("contactado");
    expect(siguienteEtapa("descartado", CATALOGO)).toBe("nuevo");
  });
  it("devuelve null si la etapa destino no está en el catálogo o la actual es desconocida", () => {
    expect(siguienteEtapa("nuevo", ["nuevo", "ganado"])).toBeNull();
    expect(siguienteEtapa("cotizado", CATALOGO)).toBeNull();
    expect(siguienteEtapa("__proto__", CATALOGO)).toBeNull();
  });
});

describe("textoAvance", () => {
  it("distingue avanzar de reactivar", () => {
    expect(textoAvance("nuevo")).toBe("Avanzar");
    expect(textoAvance("sin_respuesta")).toBe("Reactivar");
    expect(textoAvance("descartado")).toBe("Reactivar");
  });
});

describe("resumenTarjeta", () => {
  it("prioriza resumen, luego mensaje, luego asunto y normaliza espacios", () => {
    expect(resumenTarjeta({ resumen: "  a \n b ", mensaje: "m", asunto: "x" })).toBe("a b");
    expect(resumenTarjeta({ resumen: "  ", mensaje: "m", asunto: "x" })).toBe("m");
    expect(resumenTarjeta({ resumen: null, mensaje: null, asunto: "x" })).toBe("x");
    expect(resumenTarjeta({})).toBe("");
  });
  it("trunca textos largos", () => {
    const r = resumenTarjeta({ resumen: "a".repeat(400) });
    expect(r.length).toBe(180);
    expect(r.endsWith("…")).toBe(true);
  });
});

describe("diasDesde", () => {
  it("calcula días completos y tolera vacíos o inválidos", () => {
    const ahora = Date.parse("2026-11-30T12:00:00Z");
    expect(diasDesde("2026-11-28T11:00:00Z", ahora)).toBe(2);
    expect(diasDesde("2026-12-01T00:00:00Z", ahora)).toBe(0);
    expect(diasDesde(null, ahora)).toBeNull();
    expect(diasDesde("no-fecha", ahora)).toBeNull();
  });
});
