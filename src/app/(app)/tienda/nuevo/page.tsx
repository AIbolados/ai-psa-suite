import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { crearProducto } from "../actions";
import { ProductForm } from "../product-form";

export const metadata = { title: "Nuevo producto — Tienda" };

export default async function NuevoProductoPage() {
  const { canWrite } = await getSessionProfile();
  if (!canWrite) redirect("/tienda");

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Nuevo producto</h1>
        <p className="mt-1 text-sm text-muted">
          Crea un equipo en el catálogo. Al marcarlo como Publicado quedará disponible en el storefront público vía API.
        </p>
      </header>
      <ProductForm action={crearProducto} />
    </div>
  );
}
