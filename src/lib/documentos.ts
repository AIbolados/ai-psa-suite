// Reglas de los documentos de proyecto. Deben coincidir con el bucket `project-documents`
// (migraciones 20261026200420 y 20261028130000): 25 MB, tipos MIME fijos y ruta <project_id>/<archivo>.

export const DOCUMENTOS_BUCKET = "project-documents";
export const DOCUMENTO_MAX_BYTES = 26_214_400;

/** MIME permitido → extensiones asociadas (la primera es la habitual). */
export const DOCUMENTO_MIME: Record<string, string[]> = {
  "application/pdf": ["pdf"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.ms-excel": ["xls"],
  "application/msword": ["doc"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
};

export const DOCUMENTO_ACCEPT = Object.values(DOCUMENTO_MIME)
  .flat()
  .map((e) => `.${e}`)
  .join(",");

const MIME_POR_EXTENSION = new Map(Object.entries(DOCUMENTO_MIME).flatMap(([mime, exts]) => exts.map((e) => [e, mime] as const)));

export function extension(nombre: string): string {
  const i = nombre.lastIndexOf(".");
  return i > 0 && i < nombre.length - 1 ? nombre.slice(i + 1).toLowerCase() : "";
}

/** MIME efectivo del archivo: el del navegador si está permitido; si viene vacío, el que corresponde a la extensión. */
export function mimeDeArchivo(nombre: string, tipoNavegador: string): string | null {
  if (tipoNavegador in DOCUMENTO_MIME) return tipoNavegador;
  if (tipoNavegador === "" || tipoNavegador === "application/octet-stream") return MIME_POR_EXTENSION.get(extension(nombre)) ?? null;
  return null;
}

/** Nombre apto para una clave de Storage: ASCII, sin espacios ni separadores, conservando la extensión. */
export function nombreArchivoSeguro(nombre: string): string {
  const ext = extension(nombre);
  const base = (ext ? nombre.slice(0, -(ext.length + 1)) : nombre)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/[._-]{2,}/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 80);
  const seguro = base || "documento";
  const extSegura = ext.replace(/[^a-z0-9]/g, "").slice(0, 5);
  return extSegura ? `${seguro}.${extSegura}` : seguro;
}

export function rutaDocumento(projectId: string, id: string, nombre: string): string {
  return `${projectId}/${id}-${nombreArchivoSeguro(nombre)}`;
}

const UUID_MINUSCULAS = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Ruta válida: <project_id en minúsculas>/<un solo segmento con caracteres seguros>. */
export function rutaValida(projectId: string, ruta: string): boolean {
  if (!UUID_MINUSCULAS.test(projectId) || !ruta.startsWith(`${projectId}/`)) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(ruta.slice(projectId.length + 1));
}

/** Nombre del archivo descargado: el nombre del documento, con la extensión de la ruta si no la trae. */
export function nombreDescarga(nombre: string, ruta: string): string {
  const limpio = nombre.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim() || "documento";
  const ext = extension(ruta);
  return ext && extension(limpio) !== ext ? `${limpio}.${ext}` : limpio;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
