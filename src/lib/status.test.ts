import { describe, expect, it } from "vitest";
import { buildStatusIndex } from "./status";

const rows = [
  { grupo: "estado_general", codigo: "pagado", etiqueta: "Pagado", tono: "ok", orden: 7 },
  { grupo: "estado_general", codigo: "rechazado", etiqueta: "Rechazado", tono: "bad", orden: 8 },
  { grupo: "estado_general", codigo: "en_ejecucion", etiqueta: "En ejecución", tono: "info", orden: 2 },
  { grupo: "estado_doc", codigo: "rechazo", etiqueta: "Rechazo", tono: "raro", orden: 4 },
];

describe("buildStatusIndex", () => {
  const idx = buildStatusIndex(rows);
  it("devuelve etiqueta y tono del catálogo", () => {
    expect(idx.label("estado_general", "pagado")).toBe("Pagado");
    expect(idx.tone("estado_general", "rechazado")).toBe("bad");
  });
  it("códigos desconocidos caen en el código y tono neutral; nulo → guion", () => {
    expect(idx.label("estado_general", "nuevo")).toBe("nuevo");
    expect(idx.tone("estado_general", "nuevo")).toBe("neutral");
    expect(idx.label("estado_general", null)).toBe("—");
  });
  it("un tono inválido se trata como neutral", () => {
    expect(idx.tone("estado_doc", "rechazo")).toBe("neutral");
  });
  it("lista el grupo ordenado", () => {
    expect(idx.list("estado_general").map((r) => r.codigo)).toEqual(["en_ejecucion", "pagado", "rechazado"]);
  });
});
