import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { InformeError, leerInformeSite } from "./informe-site";

type Fila = (string | number | Date | null)[];

async function libro(opts: {
  actividades?: Fila[];
  materiales?: Fila[];
  gastos?: Fila[];
  sinHoja?: string;
  totales?: boolean;
} = {}): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const hojas: Record<string, { enc: string[]; filas: Fila[]; total?: Fila }> = {
    Actividades: {
      enc: ["Descripción", "Proyecto", "Responsable", "Estado", "Inicio programado", "Término programado", "Inicio real", "Término real", "Depende de actividad", "Horas previstas", "Costo hora previsto CLP", "Costo previsto CLP", "Avance", "Observaciones / pendientes"],
      filas: opts.actividades ?? [
        ["Bandeja", "P1", "Juan", "Terminada", d("2026-10-29"), d("2026-11-01"), d("2026-10-29"), d("2026-11-01"), null, 15, 24327, 364905, 1, null],
        ["Rack", "P1", "Juan", "En curso", d("2026-10-29"), d("2026-10-30"), null, null, null, 2, 25327, 50654, 0.5, "pend"],
      ],
      total: [null, null, null, null, null, null, null, null, null, null, null, 415559, null, null],
    },
    Materiales: {
      enc: ["Descripción", "Proyecto", "Unidad", "Cantidad prevista", "Cantidad recibida", "Cantidad consumida", "Cantidad devuelta", "Sobrante disponible", "Costo unitario CLP", "Costo previsto CLP", "Costo real al consumo CLP", "Observaciones / pendientes"],
      filas: opts.materiales ?? [
        ["Tira 40x16", "P1", "Tira", 40, 65, 65, 0, 0, 1900, 76000, 123500, null],
        ["Cable", "P1", "Caja", 5, 5, 4, 1, 0, 102500, 512500, 410000, null],
      ],
      total: [null, null, null, null, null, null, null, null, null, null, 533500, null],
    },
    Gastos: {
      enc: ["Descripción", "Proyecto", "Responsable", "Categoría", "Fecha", "Costo previsto CLP", "Costo real CLP", "Desviación CLP", "Referencia comprobante", "Observaciones / pendientes"],
      filas: opts.gastos ?? [
        ["Traslado", "P1", null, "Transporte", d("2026-10-29"), 180000, 150000, -30000, null, null],
        ["Hotel", "P1", null, "Alojamiento", d("2026-10-29"), 225000, 225000, 0, "F-1", null],
      ],
      total: [null, null, null, null, null, null, 375000, null, null, null],
    },
  };
  for (const [nombre, h] of Object.entries(hojas)) {
    if (nombre === opts.sinHoja) continue;
    const ws = wb.addWorksheet(nombre);
    ws.addRow([`PSA · ${nombre}`]);
    ws.addRow(["P1 · Exportado 2026-11-05"]);
    ws.addRow(["nota"]);
    ws.addRow([]);
    ws.addRow(h.enc);
    h.filas.forEach((f) => ws.addRow(f));
    if (opts.totales !== false && h.total) ws.addRow(h.total);
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("leerInformeSite", () => {
  it("lee actividades, materiales y gastos con claves estables", async () => {
    const r = await leerInformeSite(await libro());
    expect(r.proyecto).toBe("P1");
    expect(r.fechaExport).toBe("2026-11-05");
    expect(r.actividades).toHaveLength(2);
    expect(r.actividades[0]).toMatchObject({ clave: "act:bandeja", horas: 15, costo_hora: 24327, avance_pct: 100, ini_prog: "2026-10-29", fin_real: "2026-11-01", responsable: "Juan" });
    expect(r.actividades[1]).toMatchObject({ avance_pct: 50, ini_real: null, notas: "pend" });
    expect(r.materiales[1]).toMatchObject({ clave: "mat:cable", unidad: "caja", consumida: 4, devuelta: 1, costo_unitario: 102500 });
    expect(r.gastos[0]).toMatchObject({ clave: "gas:2026-10-29:traslado", categoria: "transporte", previsto: 180000, real: 150000, comprobante: null });
    expect(r.gastos[1]!.comprobante).toBe("F-1");
  });

  it("avisa lo que el Site no entrega, sin bloquear", async () => {
    const r = await leerInformeSite(await libro());
    expect(r.avisos.some((a) => a.includes("Costo por hora distinto"))).toBe(true);
    expect(r.avisos.some((a) => a.includes("no entrega horas reales"))).toBe(true);
    expect(r.avisos.some((a) => a.includes("1 de 2 gastos sin comprobante"))).toBe(true);
    expect(r.avisos.some((a) => a.includes("no coincide"))).toBe(false);
  });

  it("detecta totales declarados que no cuadran con las filas", async () => {
    const r = await leerInformeSite(await libro({ materiales: [["Tira", "P1", "Tira", 40, 65, 65, 0, 0, 1900, 76000, 123500, null]] }));
    expect(r.avisos.some((a) => a.startsWith("Materiales: el total real declarado"))).toBe(true);
  });

  it("detecta sobrante y costos declarados incoherentes", async () => {
    const r = await leerInformeSite(
      await libro({
        actividades: [["A", "P1", null, "x", null, null, null, null, null, 10, 1000, 9000, 1, null]],
        materiales: [["M", "P1", "un", 10, 10, 5, 0, 0, 100, 1000, 999, null]],
        gastos: [["G", "P1", null, "Transporte", null, 100, 80, -5, null, null]],
        totales: false,
      }),
    );
    expect(r.avisos.some((a) => a.includes("Actividades fila 6: costo previsto 9000"))).toBe(true);
    expect(r.avisos.some((a) => a.includes("sobrante declarado 0"))).toBe(true);
    expect(r.avisos.some((a) => a.includes("costo real declarado 999"))).toBe(true);
    expect(r.avisos.some((a) => a.includes("desviación declarada -5"))).toBe(true);
  });

  it("claves únicas si hay descripciones repetidas", async () => {
    const r = await leerInformeSite(
      await libro({ actividades: [["Misma", "P1", null, "x", null, null, null, null, null, 1, 100, 100, 0, null], ["Misma", "P1", null, "x", null, null, null, null, null, 1, 100, 100, 0, null]], totales: false }),
    );
    expect(r.actividades.map((a) => a.clave)).toEqual(["act:misma", "act:misma#2"]);
  });

  it("rechaza con todos los problemas: proyecto mezclado, avance, unidad, categoría, horas", async () => {
    const buf = await libro({
      actividades: [["A", "P1", null, "x", null, null, null, null, null, 0, 1000, 0, 100, null], ["B", "OTRO", null, "x", null, null, null, null, null, 2, 1000, 2000, 1, null]],
      materiales: [["M", "P1", "pallet", 1, 1, 1, 0, 0, 1, 1, 1, null]],
      gastos: [["G", "P1", null, "Varios", null, 1, 1, 0, null, null]],
      totales: false,
    });
    const err = await leerInformeSite(buf).catch((e) => e);
    expect(err).toBeInstanceOf(InformeError);
    const t = (err as InformeError).problemas.join("\n");
    expect(t).toContain("mezcla proyectos");
    expect(t).toContain("horas previstas deben ser > 0");
    expect(t).toContain("fracción 0–1");
    expect(t).toContain('unidad "pallet"');
    expect(t).toContain('categoría "Varios"');
  });

  it("rechaza materiales con cantidad prevista 0", async () => {
    const err = await leerInformeSite(await libro({ materiales: [["M", "P1", "un", 0, 2, 2, 0, 0, 100, 0, 200, null]], totales: false })).catch((e) => e);
    expect((err as InformeError).problemas.join("\n")).toContain("cantidad prevista debe ser > 0");
  });

  it("rechaza hoja faltante, archivo inválido y fechas incoherentes", async () => {
    await expect(leerInformeSite(await libro({ sinHoja: "Gastos" }))).rejects.toThrow('Falta la hoja "Gastos"');
    await expect(leerInformeSite(new Uint8Array([1, 2, 3]))).rejects.toThrow("no es un Excel");
    const d = (s: string) => new Date(`${s}T00:00:00Z`);
    await expect(
      leerInformeSite(await libro({ actividades: [["A", "P1", null, "x", d("2026-11-05"), d("2026-11-01"), null, null, null, 1, 100, 100, 0, null]], totales: false })),
    ).rejects.toThrow("término programado anterior al inicio");
  });
});

describe("informePayloadSchema (validación del servidor)", () => {
  it("acepta lo que produce el parser", async () => {
    const { informePayloadSchema, clavesDuplicadas } = await import("./schemas/informe");
    const r = await leerInformeSite(await libro());
    const p = informePayloadSchema.safeParse(JSON.parse(JSON.stringify({ proyecto: r.proyecto, actividades: r.actividades, materiales: r.materiales, gastos: r.gastos })));
    expect(p.success).toBe(true);
    if (p.success) expect(clavesDuplicadas(p.data)).toBeNull();
  });

  it("rechaza datos manipulados", async () => {
    const { informePayloadSchema, clavesDuplicadas } = await import("./schemas/informe");
    const r = await leerInformeSite(await libro());
    const base = { proyecto: r.proyecto, actividades: r.actividades, materiales: r.materiales, gastos: r.gastos };
    const malo = (cambio: object) => informePayloadSchema.safeParse(JSON.parse(JSON.stringify({ ...base, ...cambio }))).success;
    expect(malo({ actividades: [{ ...r.actividades[0], horas: 0 }] })).toBe(false);
    expect(malo({ actividades: [{ ...r.actividades[0], avance_pct: 101 }] })).toBe(false);
    expect(malo({ materiales: [{ ...r.materiales[0], unidad: "pallet" }] })).toBe(false);
    expect(malo({ gastos: [{ ...r.gastos[0], categoria: "otros" }] })).toBe(false);
    expect(malo({ gastos: [{ ...r.gastos[0], real: -1 }] })).toBe(false);
    expect(malo({ gastos: [{ ...r.gastos[0], fecha: "29/10/2026" }] })).toBe(false);
    expect(malo({ proyecto: "" })).toBe(false);
    const dup = informePayloadSchema.parse(JSON.parse(JSON.stringify({ ...base, actividades: [r.actividades[0], r.actividades[0]] })));
    expect(clavesDuplicadas(dup)).toBe("act:bandeja");
  });
});
