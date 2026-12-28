import { describe, expect, it } from "vitest";
import { documentoSchema } from "./schemas/documento";
import { formatBytes, mimeDeArchivo, nombreArchivoSeguro, nombreDescarga, rutaDocumento, rutaValida } from "./documentos";

const PID = "15444a09-1ab2-4c40-a77d-ae80ff47b940";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

describe("nombreArchivoSeguro", () => {
  it("quita tildes, espacios y símbolos y conserva la extensión", () => {
    expect(nombreArchivoSeguro("Orden de Compra N°2026-CL-082.pdf")).toBe("Orden_de_Compra_N_2026-CL-082.pdf");
    expect(nombreArchivoSeguro("PTP0126 Planta Norte - Formulario Presupuestov2.xlsx")).toBe("PTP0126_Planta_Norte_Formulario_Presupuestov2.xlsx");
    expect(nombreArchivoSeguro("Instalación ñandú.PDF")).toBe("Instalacion_nandu.pdf");
  });
  it("no deja separadores de ruta ni puntos iniciales", () => {
    expect(nombreArchivoSeguro("../../etc/passwd.pdf")).toBe("etc_passwd.pdf");
    expect(nombreArchivoSeguro(".oculto.png")).toBe("oculto.png");
  });
  it("usa un nombre por defecto si no queda nada", () => {
    expect(nombreArchivoSeguro("***.pdf")).toBe("documento.pdf");
    expect(nombreArchivoSeguro("")).toBe("documento");
  });
  it("limita el largo", () => {
    expect(nombreArchivoSeguro(`${"a".repeat(300)}.pdf`).length).toBeLessThanOrEqual(84);
  });
});

describe("mimeDeArchivo", () => {
  it("acepta los tipos permitidos", () => {
    expect(mimeDeArchivo("a.pdf", "application/pdf")).toBe("application/pdf");
  });
  it("deduce por extensión si el navegador no informa el tipo", () => {
    expect(mimeDeArchivo("p.xlsx", "")).toBe(XLSX);
    expect(mimeDeArchivo("p.JPG", "application/octet-stream")).toBe("image/jpeg");
  });
  it("rechaza lo no permitido", () => {
    expect(mimeDeArchivo("a.exe", "application/x-msdownload")).toBeNull();
    expect(mimeDeArchivo("a.exe", "")).toBeNull();
    expect(mimeDeArchivo("a.svg", "image/svg+xml")).toBeNull();
  });
});

describe("rutaValida / rutaDocumento", () => {
  it("la ruta generada es válida para su proyecto", () => {
    const ruta = rutaDocumento(PID, "11111111-1111-4111-8111-111111111111", "Oc 082.pdf");
    expect(ruta).toBe(`${PID}/11111111-1111-4111-8111-111111111111-Oc_082.pdf`);
    expect(rutaValida(PID, ruta)).toBe(true);
  });
  it("rechaza otro proyecto, subcarpetas, recorridos y mayúsculas", () => {
    expect(rutaValida(PID, "11111111-1111-4111-8111-111111111111/a.pdf")).toBe(false);
    expect(rutaValida(PID, `${PID}/sub/a.pdf`)).toBe(false);
    expect(rutaValida(PID, `${PID}/../a.pdf`)).toBe(false);
    expect(rutaValida(PID, `${PID}/.a.pdf`)).toBe(false);
    expect(rutaValida(PID, `${PID}/`)).toBe(false);
    expect(rutaValida(PID.toUpperCase(), `${PID.toUpperCase()}/a.pdf`)).toBe(false);
  });
});

describe("nombreDescarga", () => {
  it("agrega la extensión de la ruta si el nombre no la trae", () => {
    expect(nombreDescarga("OC Acme", `${PID}/x-OC.pdf`)).toBe("OC Acme.pdf");
    expect(nombreDescarga("OC Acme.pdf", `${PID}/x-OC.pdf`)).toBe("OC Acme.pdf");
  });
  it("limpia caracteres no válidos en nombres de archivo", () => {
    expect(nombreDescarga('a/b:c"d', `${PID}/x.pdf`)).toBe("a_b_c_d.pdf");
  });
});

describe("formatBytes", () => {
  it("formatea B, KB y MB", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(580685)).toBe("567 KB");
    expect(formatBytes(5508597)).toBe("5,3 MB");
  });
});

describe("documentoSchema", () => {
  const base = {
    project_id: PID,
    tipo: "oc",
    nombre: " OC 2026-CL-082 ",
    storage_path: `${PID}/11111111-1111-4111-8111-111111111111-OC.pdf`,
    mime_type: "application/pdf",
    size_bytes: "580685",
  };
  it("acepta un documento válido y normaliza", () => {
    const r = documentoSchema.safeParse(base);
    expect(r.success && r.data.nombre).toBe("OC 2026-CL-082");
    expect(r.success && r.data.size_bytes).toBe(580685);
  });
  it.each([
    ["ruta de otro proyecto", { storage_path: "11111111-1111-4111-8111-111111111111/a.pdf" }],
    ["tipo MIME no permitido", { mime_type: "text/html" }],
    ["archivo vacío", { size_bytes: "0" }],
    ["más de 25 MB", { size_bytes: "26214401" }],
    ["tamaño decimal", { size_bytes: "10.5" }],
    ["nombre vacío", { nombre: "   " }],
    ["tipo con mayúsculas", { tipo: "OC" }],
  ])("rechaza %s", (_n, cambio) => {
    expect(documentoSchema.safeParse({ ...base, ...cambio }).success).toBe(false);
  });
});
