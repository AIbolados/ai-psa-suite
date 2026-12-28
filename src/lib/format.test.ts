import { describe, expect, it } from "vitest";
import { formatCLP, formatDate, formatDateTime, todayISO } from "./format";

const normaliza = (s: string) => s.replace(/ /g, " ");

describe("formatCLP", () => {
  it("usa punto de miles y sin decimales", () => {
    expect(normaliza(formatCLP(1334486))).toBe("$1.334.486");
    expect(normaliza(formatCLP(0))).toBe("$0");
  });
  it("devuelve guion para nulos", () => {
    expect(formatCLP(null)).toBe("—");
    expect(formatCLP(undefined)).toBe("—");
  });
});

describe("formatDate", () => {
  it("no corre el día", () => {
    expect(formatDate("2026-01-01")).toBe("01-01-2026");
    expect(formatDate("2026-12-31")).toBe("31-12-2026");
  });
  it("valores inválidos o vacíos → guion", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("2026-1-1")).toBe("—");
  });
});

describe("formatDateTime", () => {
  it("convierte a la zona indicada (UTC-3 en verano austral)", () => {
    expect(formatDateTime("2026-01-15T03:30:00Z", "America/Santiago")).toMatch(/15-01-26|15\/01\/26/);
    expect(formatDateTime("2026-01-15T02:30:00Z", "America/Santiago")).toMatch(/14-01-26|14\/01\/26/);
  });
  it("inválido → guion", () => {
    expect(formatDateTime("no-es-fecha")).toBe("—");
  });
});

describe("todayISO", () => {
  it("tiene formato AAAA-MM-DD", () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
