import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = (
    process.env.STORE_ALLOWED_ORIGINS ??
    "https://store.example.com,http://127.0.0.1:4321,http://localhost:4321"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const match = origin && allowed.includes(origin) ? origin : allowed[0] ?? "https://store.example.com";
  return {
    "Access-Control-Allow-Origin": match,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    Vary: "Origin",
  };
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

/**
 * Catálogo público para el storefront: devuelve únicamente productos publicados y no eliminados.
 */
export async function GET(request: NextRequest) {
  const headers = {
    ...corsHeaders(request.headers.get("origin")),
    "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    "X-Content-Type-Options": "nosniff",
  };

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("store_products")
      .select(
        "id, slug, sku, categoria, titulo_es, titulo_en, subtitulo_es, subtitulo_en, descripcion_es, descripcion_en, especificaciones_es, especificaciones_en, precio_clp, en_stock, stock, destacado, garantia_dias, imagen_principal"
      )
      .eq("estado", "published")
      .is("deleted_at", null)
      .order("destacado", { ascending: false })
      .order("orden", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: "Catálogo no disponible" }, { status: 503, headers });
    }

    const products = (data ?? []).map((p) => ({
      id: p.id,
      slug: p.slug,
      sku: p.sku,
      category: p.categoria,
      priceClp: p.precio_clp,
      inStock: p.en_stock && p.stock > 0,
      featured: p.destacado,
      image: p.imagen_principal || "/brand/isotipo.svg",
      warrantyDays: p.garantia_dias,
      es: {
        title: p.titulo_es,
        subtitle: p.subtitulo_es,
        description: p.descripcion_es,
        specs: p.especificaciones_es ?? [],
      },
      en: {
        title: p.titulo_en || p.titulo_es,
        subtitle: p.subtitulo_en || p.subtitulo_es,
        description: p.descripcion_en || p.descripcion_es,
        specs: (p.especificaciones_en && p.especificaciones_en.length > 0 ? p.especificaciones_en : p.especificaciones_es) ?? [],
      },
    }));

    return NextResponse.json({ source: "erp", count: products.length, products }, { status: 200, headers });
  } catch (e) {
    console.error("[tienda/catalogo]", e instanceof Error ? e.message : "error");
    return NextResponse.json({ error: "Error consultando catálogo" }, { status: 500, headers });
  }
}
