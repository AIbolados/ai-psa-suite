import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { formatCLP, formatDateTime } from "@/lib/format";
import { KpiCard } from "@/components/kpi-card";
import { INPUT_CLASS } from "@/components/form-field";
import { StatusBadge } from "@/components/status-badge";
import { STORE_CATEGORIES, STORE_ORDER_STATES } from "@/lib/tienda/schemas";
import { actualizarEstadoPedido, eliminarProducto, toggleEstadoProducto } from "./actions";

export const metadata = { title: "Tienda Online" };

const CATEGORY_MAP = new Map<string, string>(STORE_CATEGORIES.map((c) => [c.code, c.label]));
const ORDER_TONE = new Map(STORE_ORDER_STATES.map((s) => [s.code, s]));

export default async function TiendaDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string; categoria?: string }>;
}) {
  const { supabase, canWrite } = await getSessionProfile();
  const { settings } = await getCatalogs();
  const { q, estado, categoria } = await searchParams;
  const termino = (q ?? "").replace(/[%_,()]/g, "").trim().slice(0, 100);

  let prodQuery = supabase
    .from("store_products")
    .select("*")
    .is("deleted_at", null)
    .order("estado", { ascending: false })
    .order("destacado", { ascending: false })
    .order("orden", { ascending: true });

  if (termino) prodQuery = prodQuery.or(`titulo_es.ilike.%${termino}%,sku.ilike.%${termino}%,slug.ilike.%${termino}%`);
  if (estado === "published" || estado === "draft") prodQuery = prodQuery.eq("estado", estado);
  if (categoria && CATEGORY_MAP.has(categoria)) prodQuery = prodQuery.eq("categoria", categoria);

  const [{ data: products, error: prodErr }, { data: allProducts }, { data: orders }] = await Promise.all([
    prodQuery,
    supabase.from("store_products").select("id, estado, en_stock, stock, precio_clp").is("deleted_at", null),
    supabase.from("store_orders").select("*").order("created_at", { ascending: false }).limit(20),
  ]);

  // Si aún no se aplica la migración 20261207190000_modulo_tienda.sql en Supabase, mostrar aviso limpio
  if (prodErr?.code === "42P01" || prodErr?.message?.includes("store_products")) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Tienda Online</h1>
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-6 text-sm">
          <p className="font-semibold">Migración pendiente en Supabase</p>
          <p className="mt-1 text-muted">
            El módulo de Tienda ya está instalado en el ERP, pero falta aplicar la migración{" "}
            <code className="font-mono text-xs">supabase/migrations/20261207190000_modulo_tienda.sql</code> y luego importar los 12 productos con{" "}
            <code className="font-mono text-xs">scripts/importar-tienda.py</code>.
          </p>
        </div>
      </div>
    );
  }

  const totals = allProducts ?? [];
  const publishedCount = totals.filter((p) => p.estado === "published").length;
  const draftCount = totals.filter((p) => p.estado === "draft").length;
  const inStockCount = totals.filter((p) => p.en_stock && p.stock > 0).length;
  const pendingOrders = (orders ?? []).filter((o) => o.estado_pago === "pendiente").length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Tienda Online (Storefront API)</h1>
          <p className="mt-1 text-sm text-muted">
            Administra productos, precios CLP, descripciones ES/EN, imágenes y pedidos web desde una sola fuente de verdad.
          </p>
        </div>
        {canWrite && (
          <Link
            href="/tienda/nuevo"
            className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-gt-green-dark"
          >
            + Nuevo producto
          </Link>
        )}
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Publicados en web" value={String(publishedCount)} hint={`${totals.length} totales en catálogo`} />
        <KpiCard label="Borradores ocultos" value={String(draftCount)} hint="Solo visibles en ERP" />
        <KpiCard label="Con stock inmediato" value={String(inStockCount)} hint="Disponibles para despacho" />
        <KpiCard label="Pedidos web pendientes" value={String(pendingOrders)} hint={`${(orders ?? []).length} recientes`} />
      </div>

      {/* Buscador y filtros */}
      <form method="get" className="flex flex-wrap gap-2" role="search">
        <input
          name="q"
          defaultValue={termino}
          placeholder="Buscar título, SKU o slug…"
          aria-label="Buscar producto"
          className={`${INPUT_CLASS} max-w-xs`}
        />
        <select name="estado" defaultValue={estado ?? ""} className={`${INPUT_CLASS} w-auto`}>
          <option value="">Todos los estados</option>
          <option value="published">Publicados</option>
          <option value="draft">Borradores</option>
        </select>
        <select name="categoria" defaultValue={categoria ?? ""} className={`${INPUT_CLASS} w-auto`}>
          <option value="">Todas las categorías</option>
          {STORE_CATEGORIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        <button type="submit" className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-gt-surface">
          Filtrar
        </button>
        {(termino || estado || categoria) && (
          <Link href="/tienda" className="self-center text-sm text-brand-text underline">
            Limpiar
          </Link>
        )}
      </form>

      {/* Tabla de productos */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-gt-surface text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3">Producto</th>
              <th className="px-4 py-3">Categoría</th>
              <th className="px-4 py-3 text-right">Precio CLP</th>
              <th className="px-4 py-3 text-right">Stock</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(products ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  No hay productos que coincidan con el filtro.
                </td>
              </tr>
            ) : (
              (products ?? []).map((p) => (
                <tr key={p.id} className="hover:bg-gt-surface/50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white p-1">
                        {p.imagen_principal ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.imagen_principal} alt={p.titulo_es} className="max-h-full w-auto object-contain" />
                        ) : (
                          <span className="text-[10px] text-muted">Sin foto</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <Link href={`/tienda/${p.id}`} className="font-medium text-brand-text hover:underline">
                          {p.titulo_es}
                        </Link>
                        <p className="font-mono text-xs text-muted">
                          {p.sku} · /{p.slug}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{CATEGORY_MAP.get(p.categoria) ?? p.categoria}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                    {formatCLP(p.precio_clp, settings.moneda)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {p.en_stock && p.stock > 0 ? (
                      <span>{p.stock}</span>
                    ) : (
                      <StatusBadge label="A pedido" tone="warn" />
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      label={p.estado === "published" ? "Publicado" : "Borrador"}
                      tone={p.estado === "published" ? "ok" : "neutral"}
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-2">
                      <Link
                        href={`/tienda/${p.id}`}
                        className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-gt-surface"
                      >
                        Editar
                      </Link>
                      {canWrite && (
                        <>
                          <form action={toggleEstadoProducto}>
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="estado" value={p.estado === "published" ? "draft" : "published"} />
                            <button
                              type="submit"
                              className="cursor-pointer rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-gt-surface"
                            >
                              {p.estado === "published" ? "Ocultar" : "Publicar"}
                            </button>
                          </form>
                          <form action={eliminarProducto}>
                            <input type="hidden" name="id" value={p.id} />
                            <button
                              type="submit"
                              className="cursor-pointer rounded-md border border-red-500/30 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-500/10 dark:text-red-400"
                            >
                              Borrar
                            </button>
                          </form>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pedidos web recientes */}
      <section className="space-y-3 pt-2">
        <h2 className="text-lg font-semibold">Pedidos recibidos desde la web</h2>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-gt-surface text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Método</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Fecha</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(orders ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    Aún no hay pedidos web registrados.
                  </td>
                </tr>
              ) : (
                (orders ?? []).map((o) => {
                  const toneInfo = ORDER_TONE.get(o.estado_pago as "pendiente" | "pagado" | "despachado" | "anulado");
                  return (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold">{o.codigo}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{o.cliente_nombre}</p>
                        <p className="text-xs text-muted">
                          {o.cliente_email} {o.cliente_empresa ? `· ${o.cliente_empresa}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs capitalize">{o.metodo_pago}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatCLP(o.total_clp, settings.moneda)}
                      </td>
                      <td className="px-4 py-3">
                        {canWrite ? (
                          <form action={actualizarEstadoPedido} className="inline-flex items-center gap-1.5">
                            <input type="hidden" name="id" value={o.id} />
                            <select
                              name="estado_pago"
                              defaultValue={o.estado_pago}
                              className="rounded border border-border bg-card px-2 py-1 text-xs"
                            >
                              {STORE_ORDER_STATES.map((st) => (
                                <option key={st.code} value={st.code}>
                                  {st.label}
                                </option>
                              ))}
                            </select>
                            <button type="submit" className="cursor-pointer rounded border border-border px-2 py-1 text-xs hover:bg-gt-surface">
                              OK
                            </button>
                          </form>
                        ) : (
                          <StatusBadge label={toneInfo?.label ?? o.estado_pago} tone={toneInfo?.tone ?? "neutral"} />
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted">{formatDateTime(o.created_at, settings.timezone)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
