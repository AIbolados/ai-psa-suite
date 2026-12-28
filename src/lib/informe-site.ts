// Lectura y validación del "Informe completo" exportado por el Site (xlsx).
// Contrato estándar: hojas Actividades, Materiales y Gastos con la fila de encabezados en cualquier fila ≤ 15
// (se ubica por el texto "Descripción"). Las columnas se identifican por nombre, no por posición.
// Devuelve el payload que consume la función SQL `aplicar_informe_site` más avisos de calidad de datos.

import ExcelJS from "exceljs";
import { normalizar } from "./informe-site-tipos";
import type { ActividadPayload, GastoPayload, InformeSite, MaterialPayload } from "./informe-site-tipos";

export { normalizar };
export type { ActividadPayload, GastoPayload, InformeSite, MaterialPayload };

export class InformeError extends Error {
  readonly problemas: string[];
  constructor(problemas: string[]) {
    super(problemas.slice(0, 8).join(" · "));
    this.name = "InformeError";
    this.problemas = problemas;
  }
}

const MAX_FILAS = 500;
const MAX_COLUMNAS = 40;

const UNIDADES: Record<string, string> = {
  un: "un", unidad: "un", unidades: "un", "c/u": "un", cu: "un", u: "un",
  m: "m", mt: "m", mts: "m", metro: "m", metros: "m",
  kg: "kg", gl: "gl", global: "gl", hh: "hh", caja: "caja", cajas: "caja", rollo: "rollo", rollos: "rollo", tira: "tira", tiras: "tira",
};
const CATEGORIAS_GASTO: Record<string, string> = {
  transporte: "transporte", alojamiento: "alojamiento", alimentacion: "alimentacion",
};

function slug(s: string): string {
  return normalizar(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "sin-nombre";
}

type Celda = ExcelJS.CellValue;
function plano(v: Celda): string | number | boolean | Date | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "object" && !(v instanceof Date)) {
    if ("result" in v) return plano((v as { result?: Celda }).result ?? null);
    if ("richText" in v) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("");
    if ("text" in v) return String((v as { text: unknown }).text);
    if ("error" in v) return null;
    return null;
  }
  return v as string | number | boolean | Date;
}
const texto = (v: Celda): string | null => {
  const p = plano(v);
  if (p === null) return null;
  const t = p instanceof Date ? p.toISOString().slice(0, 10) : String(p).trim();
  return t === "" ? null : t;
};

type Hoja = {
  nombre: string;
  ws: ExcelJS.Worksheet;
  cols: Map<string, number>;
  filaEnc: number;
  problemas: string[];
};

function abrirHoja(wb: ExcelJS.Workbook, nombre: string, requeridas: string[], problemas: string[]): Hoja | null {
  const ws = wb.worksheets.find((w) => normalizar(w.name) === normalizar(nombre));
  if (!ws) {
    problemas.push(`Falta la hoja "${nombre}".`);
    return null;
  }
  let filaEnc = 0;
  for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
    if (normalizar(texto(ws.getRow(r).getCell(1).value) ?? "") === "descripcion") {
      filaEnc = r;
      break;
    }
  }
  if (!filaEnc) {
    problemas.push(`Hoja "${nombre}": no se encontró la fila de encabezados (columna A = "Descripción").`);
    return null;
  }
  const cols = new Map<string, number>();
  const fila = ws.getRow(filaEnc);
  for (let c = 1; c <= MAX_COLUMNAS; c++) {
    const h = texto(fila.getCell(c).value);
    if (h && !cols.has(normalizar(h))) cols.set(normalizar(h), c);
  }
  const faltan = requeridas.filter((h) => !cols.has(h));
  if (faltan.length) {
    problemas.push(`Hoja "${nombre}": faltan columnas ${faltan.map((h) => `"${h}"`).join(", ")}.`);
    return null;
  }
  if (ws.rowCount - filaEnc > MAX_FILAS) {
    problemas.push(`Hoja "${nombre}": más de ${MAX_FILAS} filas.`);
    return null;
  }
  return { nombre, ws, cols, filaEnc, problemas };
}

const valor = (h: Hoja, fila: number, col: string): Celda =>
  h.cols.has(col) ? h.ws.getRow(fila).getCell(h.cols.get(col)!).value : null;

function num(h: Hoja, fila: number, col: string, opts: { opcional?: boolean; entero?: boolean; negativo?: boolean } = {}): number | null {
  const p = plano(valor(h, fila, col));
  if (p === null || p === "") {
    if (opts.opcional) return null;
    h.problemas.push(`${h.nombre} fila ${fila}: "${col}" vacío.`);
    return null;
  }
  const n = typeof p === "number" ? p : typeof p === "string" ? Number(p.trim()) : NaN;
  if (!Number.isFinite(n) || (n < 0 && !opts.negativo)) {
    h.problemas.push(`${h.nombre} fila ${fila}: "${col}" no es un número válido${opts.negativo ? "" : " (≥ 0)"}.`);
    return null;
  }
  if (opts.entero && !Number.isInteger(n)) {
    h.problemas.push(`${h.nombre} fila ${fila}: "${col}" debe ser un monto entero en CLP.`);
    return null;
  }
  return n;
}

function fecha(h: Hoja, fila: number, col: string): string | null {
  const p = plano(valor(h, fila, col));
  if (p === null || p === "") return null;
  if (p instanceof Date && !Number.isNaN(p.getTime())) return p.toISOString().slice(0, 10);
  if (typeof p === "string" && /^\d{4}-\d{2}-\d{2}/.test(p.trim())) {
    const d = new Date(`${p.trim().slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  h.problemas.push(`${h.nombre} fila ${fila}: "${col}" no es una fecha válida.`);
  return null;
}

/** Recorre las filas con descripción; las filas sin descripción se ignoran (totales). */
function filasDatos(h: Hoja): number[] {
  const out: number[] = [];
  for (let r = h.filaEnc + 1; r <= h.ws.rowCount; r++) {
    if (texto(h.ws.getRow(r).getCell(1).value)) out.push(r);
  }
  return out;
}

/** Valor de la fila de total (fila sin descripción con número en la columna). Nulo si no hay o no tiene valor guardado. */
function totalDeclarado(h: Hoja, col: string): number | null {
  const c = h.cols.get(col);
  if (!c) return null;
  for (let r = h.filaEnc + 1; r <= h.ws.rowCount; r++) {
    const row = h.ws.getRow(r);
    if (texto(row.getCell(1).value)) continue;
    const p = plano(row.getCell(c).value);
    if (typeof p === "number") return p;
  }
  return null;
}

function claveUnica(base: string, usadas: Set<string>): string {
  let k = base;
  for (let i = 2; usadas.has(k); i++) k = `${base}#${i}`;
  usadas.add(k);
  return k;
}

function unidadMaterial(h: Hoja, fila: number): string | null {
  const t = texto(valor(h, fila, "unidad"));
  const u = t ? UNIDADES[normalizar(t)] : undefined;
  if (!u) h.problemas.push(`${h.nombre} fila ${fila}: unidad "${t ?? ""}" no reconocida (${[...new Set(Object.values(UNIDADES))].join(", ")}).`);
  return u ?? null;
}

export async function leerInformeSite(buffer: ArrayBuffer | Uint8Array): Promise<InformeSite> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as ArrayBuffer);
  } catch {
    throw new InformeError(["El archivo no es un Excel (.xlsx) válido."]);
  }

  const problemas: string[] = [];
  const avisos: string[] = [];
  const hAct = abrirHoja(wb, "Actividades", ["descripcion", "proyecto", "horas previstas", "costo hora previsto clp", "avance"], problemas);
  const hMat = abrirHoja(
    wb, "Materiales",
    ["descripcion", "proyecto", "unidad", "cantidad prevista", "cantidad recibida", "cantidad consumida", "cantidad devuelta", "costo unitario clp"],
    problemas,
  );
  const hGas = abrirHoja(wb, "Gastos", ["descripcion", "proyecto", "categoria", "costo previsto clp", "costo real clp"], problemas);
  if (!hAct || !hMat || !hGas) throw new InformeError(problemas);

  // Proyecto: debe ser uno solo en las tres hojas
  const proyectos = new Map<string, string>();
  for (const h of [hAct, hMat, hGas]) {
    for (const r of filasDatos(h)) {
      const p = texto(valor(h, r, "proyecto"));
      if (!p) problemas.push(`${h.nombre} fila ${r}: sin proyecto.`);
      else proyectos.set(normalizar(p), p);
    }
  }
  if (proyectos.size === 0) problemas.push("El informe no trae filas de datos.");
  if (proyectos.size > 1) problemas.push(`El informe mezcla proyectos: ${[...proyectos.values()].join(", ")}.`);

  // Actividades
  const usadasA = new Set<string>();
  const actividades: ActividadPayload[] = [];
  const costosHora = new Set<number>();
  for (const r of filasDatos(hAct)) {
    const descripcion = texto(valor(hAct, r, "descripcion"))!;
    const horas = num(hAct, r, "horas previstas");
    const costoHora = num(hAct, r, "costo hora previsto clp", { entero: true });
    const av = num(hAct, r, "avance");
    if (horas !== null && horas <= 0) problemas.push(`Actividades fila ${r}: las horas previstas deben ser > 0.`);
    if (av !== null && av > 1) problemas.push(`Actividades fila ${r}: "Avance" debe ser una fracción 0–1 (1 = 100 %), llegó ${av}.`);
    const ini_prog = fecha(hAct, r, "inicio programado");
    const fin_prog = fecha(hAct, r, "termino programado");
    const ini_real = fecha(hAct, r, "inicio real");
    const fin_real = fecha(hAct, r, "termino real");
    if (ini_prog && fin_prog && fin_prog < ini_prog) problemas.push(`Actividades fila ${r}: término programado anterior al inicio.`);
    if (ini_real && fin_real && fin_real < ini_real) problemas.push(`Actividades fila ${r}: término real anterior al inicio.`);
    if (horas !== null && costoHora !== null && av !== null && horas > 0) {
      costosHora.add(costoHora);
      const declarado = num(hAct, r, "costo previsto clp", { opcional: true });
      if (declarado !== null && Math.abs(declarado - horas * costoHora) > 1) {
        avisos.push(`Actividades fila ${r}: costo previsto ${declarado} ≠ horas × costo hora (${horas * costoHora}).`);
      }
      actividades.push({
        clave: claveUnica(`act:${slug(descripcion)}`, usadasA),
        descripcion, responsable: texto(valor(hAct, r, "responsable")),
        horas, horas_reales: null, costo_hora: costoHora, avance_pct: Math.round(av * 100),
        ini_prog, fin_prog, ini_real, fin_real,
        notas: texto(valor(hAct, r, "observaciones / pendientes")),
      });
    }
  }
  if (costosHora.size > 1) avisos.push(`Costo por hora distinto entre actividades (${[...costosHora].sort((a, b) => a - b).join(" / ")}): confirmar tarifa oficial.`);
  if (actividades.length) avisos.push("Mano de obra: el Site no entrega horas reales; el costo real se asume igual al previsto.");
  const totAct = totalDeclarado(hAct, "costo previsto clp");
  if (totAct !== null) {
    const suma = actividades.reduce((s, a) => s + a.horas * a.costo_hora, 0);
    if (Math.abs(suma - totAct) > 1) avisos.push(`Actividades: el total declarado (${totAct}) no coincide con la suma de las filas (${suma}).`);
  }

  // Materiales
  const usadasM = new Set<string>();
  const materiales: MaterialPayload[] = [];
  for (const r of filasDatos(hMat)) {
    const descripcion = texto(valor(hMat, r, "descripcion"))!;
    const unidad = unidadMaterial(hMat, r);
    const prevista = num(hMat, r, "cantidad prevista");
    const recibida = num(hMat, r, "cantidad recibida", { opcional: true }) ?? 0;
    const consumida = num(hMat, r, "cantidad consumida", { opcional: true }) ?? 0;
    const devuelta = num(hMat, r, "cantidad devuelta", { opcional: true }) ?? 0;
    const cu = num(hMat, r, "costo unitario clp");
    if (prevista !== null && prevista <= 0) problemas.push(`Materiales fila ${r}: la cantidad prevista debe ser > 0 (material no planificado: registrar la previsión).`);
    if (consumida + devuelta > recibida) avisos.push(`Materiales fila ${r}: consumido + devuelto (${consumida + devuelta}) supera lo recibido (${recibida}).`);
    const sobrante = num(hMat, r, "sobrante disponible", { opcional: true });
    if (sobrante !== null && Math.abs(sobrante - (recibida - consumida - devuelta)) > 0.0005) {
      avisos.push(`Materiales fila ${r}: sobrante declarado ${sobrante} ≠ recibido − consumido − devuelto.`);
    }
    if (unidad && prevista !== null && prevista > 0 && cu !== null) {
      const real = num(hMat, r, "costo real al consumo clp", { opcional: true });
      if (real !== null && Math.abs(real - consumida * cu) > 1) avisos.push(`Materiales fila ${r}: costo real declarado ${real} ≠ consumido × unitario (${Math.round(consumida * cu)}).`);
      materiales.push({
        clave: claveUnica(`mat:${slug(descripcion)}`, usadasM),
        descripcion, unidad, prevista, recibida, consumida, devuelta, costo_unitario: cu,
        notas: texto(valor(hMat, r, "observaciones / pendientes")),
      });
    }
  }
  const totMat = totalDeclarado(hMat, "costo real al consumo clp");
  if (totMat !== null) {
    const suma = materiales.reduce((s, m) => s + m.consumida * m.costo_unitario, 0);
    if (Math.abs(suma - totMat) > 1) avisos.push(`Materiales: el total real declarado (${totMat}) no coincide con la suma de las filas (${Math.round(suma)}).`);
  }

  // Gastos
  const usadasG = new Set<string>();
  const gastos: GastoPayload[] = [];
  for (const r of filasDatos(hGas)) {
    const descripcion = texto(valor(hGas, r, "descripcion"))!;
    const catTxt = texto(valor(hGas, r, "categoria"));
    const categoria = catTxt ? CATEGORIAS_GASTO[normalizar(catTxt)] : undefined;
    if (!categoria) problemas.push(`Gastos fila ${r}: categoría "${catTxt ?? ""}" no reconocida (${Object.keys(CATEGORIAS_GASTO).join(", ")}).`);
    const previsto = num(hGas, r, "costo previsto clp", { entero: true });
    const real = num(hGas, r, "costo real clp", { entero: true });
    const f = fecha(hGas, r, "fecha");
    const dev = num(hGas, r, "desviacion clp", { opcional: true, negativo: true });
    if (dev !== null && previsto !== null && real !== null && Math.abs(dev - (real - previsto)) > 1) {
      avisos.push(`Gastos fila ${r}: desviación declarada ${dev} ≠ real − previsto (${real - previsto}).`);
    }
    if (categoria && previsto !== null && real !== null) {
      gastos.push({
        clave: claveUnica(`gas:${f ?? "s-f"}:${slug(descripcion)}`, usadasG),
        descripcion, responsable: texto(valor(hGas, r, "responsable")), categoria, fecha: f, previsto, real,
        comprobante: texto(valor(hGas, r, "referencia comprobante")),
        notas: texto(valor(hGas, r, "observaciones / pendientes")),
      });
    }
  }
  const sinComprobante = gastos.filter((g) => !g.comprobante).length;
  if (sinComprobante) avisos.push(`${sinComprobante} de ${gastos.length} gastos sin comprobante.`);
  const totGas = totalDeclarado(hGas, "costo real clp");
  if (totGas !== null) {
    const suma = gastos.reduce((s, g) => s + g.real, 0);
    if (Math.abs(suma - totGas) > 1) avisos.push(`Gastos: el total real declarado (${totGas}) no coincide con la suma de las filas (${suma}).`);
  }

  if (problemas.length) throw new InformeError(problemas);

  const subtitulo = texto(hAct.ws.getRow(2).getCell(1).value) ?? "";
  const exp = /Exportado\s+(\d{4}-\d{2}-\d{2})/i.exec(subtitulo);
  return {
    proyecto: [...proyectos.values()][0]!,
    fechaExport: exp?.[1] ?? null,
    actividades, materiales, gastos, avisos,
  };
}
