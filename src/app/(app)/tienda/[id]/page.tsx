import { notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { actualizarProducto, eliminarProducto } from "../actions";
import { ProductForm } from "../product-form";

export const metadata = { title: "Editar producto — Tienda" };

export default async function EditarProductoPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, canWrite } = await getSessionProfile();
  const { id } = await params;

  const { data: prod, error } = await supabase
    .from("store_products")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .single();

  if (error || !prod) notFound();

  const updateAction = actualizarProducto.bind(null, prod.id);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{prod.titulo_es}</h1>
          <p className="mt-1 font-mono text-xs text-muted">
            SKU: {prod.sku} · /tienda/{prod.slug}
          </p>
        </div>

        {canWrite && (
          <form action={eliminarProducto}>
            <input type="hidden" name="id" value={prod.id} />
            <button
              type="submit"
              className="cursor-pointer rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-500/10 dark:text-red-400"
            >
              Eliminar producto
            </button>
          </form>
        )}
      </header>

      <ProductForm
        action={updateAction}
        readOnly={!canWrite}
        initial={{
          id: prod.id,
          titulo_es: prod.titulo_es,
          titulo_en: prod.titulo_en,
          slug: prod.slug,
          sku: prod.sku,
          categoria: prod.categoria,
          precio_clp: prod.precio_clp,
          stock: prod.stock,
          en_stock: prod.en_stock,
          estado: prod.estado,
          destacado: prod.destacado,
          garantia_dias: prod.garantia_dias,
          orden: prod.orden,
          subtitulo_es: prod.subtitulo_es,
          subtitulo_en: prod.subtitulo_en,
          descripcion_es: prod.descripcion_es,
          descripcion_en: prod.descripcion_en,
          especificaciones_es: prod.especificaciones_es ?? [],
          especificaciones_en: prod.especificaciones_en ?? [],
          imagen_principal: prod.imagen_principal,
        }}
      />
    </div>
  );
}
