import { describe, expect, it } from "vitest";
import { isValidImageUrl, parseSpecsLines, pedidoWebSchema, productoSchema, slugifyProduct } from "./schemas";

describe("tienda/schemas", () => {
  it("normaliza slugs eliminando acentos y símbolos", () => {
    expect(slugifyProduct('Probador HD CCTV Cámaras Análogas 5" (4-8K)')).toBe(
      "probador-hd-cctv-camaras-analogas-5-4-8k"
    );
  });

  it("limpia líneas de especificaciones eliminando viñetas y vacías", () => {
    expect(parseSpecsLines("- Batería LFP 48V\n\n• UPS < 20ms\n* WiFi")).toEqual([
      "Batería LFP 48V",
      "UPS < 20ms",
      "WiFi",
    ]);
  });

  it("valida URLs seguras de imágenes y rechaza javascript: o http:", () => {
    expect(isValidImageUrl("/productos/powerstation-a3.png")).toBe(true);
    expect(isValidImageUrl("https://ejemplo.supabase.co/storage/v1/object/public/store-media/a/b.webp")).toBe(true);
    expect(isValidImageUrl("http://inseguro.cl/a.jpg")).toBe(false);
    expect(isValidImageUrl("javascript:alert(1)")).toBe(false);
  });

  it("valida un producto completo en CLP", () => {
    const res = productoSchema.safeParse({
      titulo_es: "PowerStation A2 2000Wh",
      slug: "powerstation-a2-2000wh",
      sku: "GT-SOR-A2",
      categoria: "energia",
      precio_clp: "2245000",
      stock: "3",
      en_stock: true,
      estado: "published",
      imagen_principal: "/productos/powerstation-a2-2000wh.webp",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.precio_clp).toBe(2245000);
      expect(res.data.stock).toBe(3);
    }
  });

  it("rechaza precio negativo o slug inválido", () => {
    const res = productoSchema.safeParse({
      titulo_es: "Equipo",
      slug: "Slug Con Espacios",
      sku: "SKU1",
      categoria: "cctv",
      precio_clp: -100,
    });
    expect(res.success).toBe(false);
  });

  it("valida un pedido web entrante", () => {
    const res = pedidoWebSchema.safeParse({
      nombre: "Juan Pérez",
      email: "juan@empresa.cl",
      metodoPago: "transferencia",
      items: [{ id: "prod-1", qty: 2 }],
    });
    expect(res.success).toBe(true);
  });
});
