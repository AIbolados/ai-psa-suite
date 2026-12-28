import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-redirect";

describe("safeNextPath", () => {
  it("acepta rutas internas", () => {
    expect(safeNextPath("/proyectos/123?x=1")).toBe("/proyectos/123?x=1");
  });
  it("rechaza URLs externas y variantes", () => {
    for (const v of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "evil", ""]) {
      expect(safeNextPath(v)).toBe("/");
    }
  });
  it("rechaza no-strings y caracteres de control", () => {
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath(["/a"])).toBe("/");
    expect(safeNextPath("/a\r\nSet-Cookie: x=1")).toBe("/");
  });
  it("usa el fallback indicado", () => {
    expect(safeNextPath("https://x.com", "/inicio")).toBe("/inicio");
  });
});
