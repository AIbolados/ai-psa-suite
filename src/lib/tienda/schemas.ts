import { z } from "zod";

export const STORE_CATEGORIES = [
  { code: "energia", label: "Energía Portátil y Respaldo LFP" },
  { code: "cctv", label: "Probadores CCTV y Redes" },
  { code: "conectividad", label: "Conectividad Cat6 / Cat6A" },
] as const;

export const STORE_ORDER_STATES = [
  { code: "pendiente", label: "Pendiente", tone: "warn" as const },
  { code: "pagado", label: "Pagado", tone: "info" as const },
  { code: "despachado", label: "Despachado", tone: "ok" as const },
  { code: "anulado", label: "Anulado", tone: "bad" as const },
] as const;

export const ALLOWED_IMAGE_MIME = new Set([
  "image/webp",
  "image/jpeg",
  "image/png",
  "image/avif",
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function slugifyProduct(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

export function parseSpecsLines(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter((line) => line.length > 0)
    .slice(0, 30);
}

export function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/productos/") || trimmed.startsWith("/media/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const productoSchema = z.object({
  titulo_es: z.string().trim().min(3, "El título en español es obligatorio (mín. 3 caracteres).").max(200),
  titulo_en: z.string().trim().max(200).default(""),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "El slug solo admite minúsculas, números y guiones.")
    .max(100),
  sku: z.string().trim().min(2, "El SKU es obligatorio.").max(64),
  categoria: z.enum(["energia", "cctv", "conectividad"]),
  precio_clp: z.coerce.number().int("El precio debe ser entero en CLP.").min(0, "El precio no puede ser negativo.").max(999999999),
  stock: z.coerce.number().int().min(0).max(999999).default(0),
  en_stock: z.boolean().default(true),
  estado: z.enum(["published", "draft"]).default("draft"),
  destacado: z.boolean().default(false),
  garantia_dias: z.coerce.number().int().min(0).max(3650).default(30),
  orden: z.coerce.number().int().min(0).max(9999).default(100),
  subtitulo_es: z.string().trim().max(260).default(""),
  subtitulo_en: z.string().trim().max(260).default(""),
  descripcion_es: z.string().trim().max(6000).default(""),
  descripcion_en: z.string().trim().max(6000).default(""),
  especificaciones_es: z.array(z.string().max(400)).default([]),
  especificaciones_en: z.array(z.string().max(400)).default([]),
  imagen_principal: z
    .string()
    .trim()
    .max(500)
    .refine(isValidImageUrl, "La imagen principal debe ser una ruta /productos/... o URL https:// válida.")
    .default(""),
});

export const pedidoWebSchema = z.object({
  nombre: z.string().trim().min(2).max(140),
  empresa: z.string().trim().max(160).optional().default(""),
  rut: z.string().trim().max(30).optional().default(""),
  email: z.string().trim().email().max(180),
  telefono: z.string().trim().max(40).optional().default(""),
  metodoPago: z.enum(["transferencia", "online"]).default("transferencia"),
  items: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(80),
        qty: z.coerce.number().int().min(1).max(99),
      })
    )
    .min(1)
    .max(50),
});

export type ProductoInput = z.infer<typeof productoSchema>;
export type PedidoWebInput = z.infer<typeof pedidoWebSchema>;
