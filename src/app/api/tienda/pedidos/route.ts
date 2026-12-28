import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { pedidoWebSchema } from "@/lib/tienda/schemas";

export const dynamic = "force-dynamic";

const MAX_BYTES = 64 * 1024;

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/**
 * Recibe pedidos autenticados desde el storefront externo.
 * Falla cerrado: requiere STORE_API_SECRET (>= 24 chars) en header x-store-secret.
 * Siempre recalcula precios reales desde store_products en el servidor.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.STORE_API_SECRET;
  const received = request.headers.get("x-store-secret");
  if (!secret || secret.length < 24 || !received || !constantTimeEqual(received, secret)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) return NextResponse.json({ error: "Payload demasiado grande" }, { status: 413 });

  let raw: unknown;
  try {
    raw = JSON.parse(await request.text());
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = pedidoWebSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    const ids = [...new Set(parsed.data.items.map((i) => i.id))];
    const { data: productos, error: errProd } = await admin
      .from("store_products")
      .select("id, sku, titulo_es, precio_clp")
      .in("id", ids)
      .eq("estado", "published")
      .is("deleted_at", null);

    if (errProd || !productos || productos.length === 0) {
      return NextResponse.json({ error: "No se encontraron productos válidos en el catálogo." }, { status: 400 });
    }

    const byId = new Map(productos.map((p) => [p.id, p]));
    let totalClp = 0;
    const verifiedItems: { id: string; sku: string; title: string; qty: number; unitClp: number }[] = [];

    for (const item of parsed.data.items) {
      const prod = byId.get(item.id);
      if (!prod) continue;
      totalClp += prod.precio_clp * item.qty;
      verifiedItems.push({
        id: prod.id,
        sku: prod.sku,
        title: prod.titulo_es,
        qty: item.qty,
        unitClp: prod.precio_clp,
      });
    }

    if (verifiedItems.length === 0) {
      return NextResponse.json({ error: "El carrito no contiene productos publicados." }, { status: 400 });
    }

    const codigo = `GT-WEB-${Date.now().toString(36).toUpperCase()}`;
    const { error: errIns } = await admin.from("store_orders").insert({
      codigo,
      cliente_nombre: parsed.data.nombre,
      cliente_empresa: parsed.data.empresa || null,
      cliente_rut: parsed.data.rut || null,
      cliente_email: parsed.data.email,
      cliente_telefono: parsed.data.telefono || null,
      metodo_pago: parsed.data.metodoPago,
      estado_pago: "pendiente",
      total_clp: totalClp,
      items: verifiedItems,
    });

    if (errIns) {
      console.error("[tienda/pedidos]", errIns.code, errIns.message);
      return NextResponse.json({ error: "No se pudo registrar el pedido." }, { status: 500 });
    }

    return NextResponse.json(
      {
        ok: true,
        order_code: codigo,
        total_clp: totalClp,
        metodo_pago: parsed.data.metodoPago,
        transfer_email: process.env.STORE_TRANSFER_EMAIL || "pedidos@example.com",
        items: verifiedItems,
      },
      { status: 201 }
    );
  } catch (e) {
    console.error("[tienda/pedidos]", e instanceof Error ? e.message : "error");
    return NextResponse.json({ error: "Error interno procesando pedido." }, { status: 500 });
  }
}
