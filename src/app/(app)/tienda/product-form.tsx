"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { FormField, INPUT_CLASS } from "@/components/form-field";
import { SubmitButton } from "@/components/submit-button";
import type { ActionState } from "@/lib/action-state";
import { STORE_CATEGORIES, slugifyProduct } from "@/lib/tienda/schemas";

export interface ProductFormValues {
  id?: string;
  titulo_es: string;
  titulo_en: string;
  slug: string;
  sku: string;
  categoria: string;
  precio_clp: number;
  stock: number;
  en_stock: boolean;
  estado: string;
  destacado: boolean;
  garantia_dias: number;
  orden: number;
  subtitulo_es: string;
  subtitulo_en: string;
  descripcion_es: string;
  descripcion_en: string;
  especificaciones_es: string[];
  especificaciones_en: string[];
  imagen_principal: string;
}

const EMPTY_VALUES: ProductFormValues = {
  titulo_es: "",
  titulo_en: "",
  slug: "",
  sku: "",
  categoria: "energia",
  precio_clp: 0,
  stock: 1,
  en_stock: true,
  estado: "draft",
  destacado: false,
  garantia_dias: 30,
  orden: 100,
  subtitulo_es: "",
  subtitulo_en: "",
  descripcion_es: "",
  descripcion_en: "",
  especificaciones_es: [],
  especificaciones_en: [],
  imagen_principal: "",
};

export function ProductForm({
  action,
  initial,
  readOnly = false,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  initial?: Partial<ProductFormValues>;
  readOnly?: boolean;
}) {
  const defaults = { ...EMPTY_VALUES, ...initial };
  const [state, formAction] = useActionState(action, undefined);
  const [slug, setSlug] = useState(defaults.slug);
  const [slugTouched, setSlugTouched] = useState(Boolean(defaults.slug));
  const [previewUrl, setPreviewUrl] = useState(defaults.imagen_principal);

  return (
    <form action={formAction} className="space-y-6">
      {state?.error && (
        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {state.error}
        </div>
      )}
      {state?.ok && (
        <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300">
          {state.mensaje ?? "Cambios guardados."}
        </div>
      )}

      {/* Bloque 1: Identificación, precio y stock */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <h2 className="text-base font-semibold">Datos principales y precio</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <FormField label="Título en español *" htmlFor="titulo_es">
            <input
              id="titulo_es"
              name="titulo_es"
              required
              disabled={readOnly}
              defaultValue={defaults.titulo_es}
              onChange={(e) => {
                if (!slugTouched) setSlug(slugifyProduct(e.target.value));
              }}
              className={INPUT_CLASS}
              placeholder="Ej. PowerStation A2 — Estación de Energía Portátil 2000 W / 2000 Wh"
            />
          </FormField>

          <FormField label="Título en inglés (SEO EN)" htmlFor="titulo_en">
            <input
              id="titulo_en"
              name="titulo_en"
              disabled={readOnly}
              defaultValue={defaults.titulo_en}
              className={INPUT_CLASS}
              placeholder="Opcional: si queda vacío usa el título en español"
            />
          </FormField>

          <FormField label="Slug URL SEO *" htmlFor="slug" hint="URL pública: /tienda/<slug>">
            <input
              id="slug"
              name="slug"
              required
              disabled={readOnly}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              className={`${INPUT_CLASS} font-mono text-xs`}
              placeholder="powerstation-a2-2000wh-lfp"
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="SKU *" htmlFor="sku">
              <input
                id="sku"
                name="sku"
                required
                disabled={readOnly}
                defaultValue={defaults.sku}
                className={`${INPUT_CLASS} font-mono text-xs`}
                placeholder="GT-SOR-A2"
              />
            </FormField>

            <FormField label="Categoría *" htmlFor="categoria">
              <select id="categoria" name="categoria" disabled={readOnly} defaultValue={defaults.categoria} className={INPUT_CLASS}>
                {STORE_CATEGORIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label="Precio CLP *" htmlFor="precio_clp" hint="Entero en pesos chilenos">
            <input
              id="precio_clp"
              name="precio_clp"
              type="number"
              min={0}
              step={1}
              required
              disabled={readOnly}
              defaultValue={defaults.precio_clp}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </FormField>

          <FormField label="Stock físico" htmlFor="stock">
            <input
              id="stock"
              name="stock"
              type="number"
              min={0}
              step={1}
              disabled={readOnly}
              defaultValue={defaults.stock}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </FormField>

          <FormField label="Estado en web" htmlFor="estado">
            <select id="estado" name="estado" disabled={readOnly} defaultValue={defaults.estado} className={INPUT_CLASS}>
              <option value="published">Publicado (visible en storefront)</option>
              <option value="draft">Borrador (oculto en web)</option>
            </select>
          </FormField>

          <FormField label="Garantía (días)" htmlFor="garantia_dias">
            <input
              id="garantia_dias"
              name="garantia_dias"
              type="number"
              min={0}
              disabled={readOnly}
              defaultValue={defaults.garantia_dias}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </FormField>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1 text-sm">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input type="checkbox" name="en_stock" disabled={readOnly} defaultChecked={defaults.en_stock} className="size-4 accent-brand" />
            <span>Disponible para compra inmediata</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input type="checkbox" name="destacado" disabled={readOnly} defaultChecked={defaults.destacado} className="size-4 accent-brand" />
            <span>Destacar en portada</span>
          </label>
          <div className="inline-flex items-center gap-2">
            <label htmlFor="orden" className="text-muted">Orden:</label>
            <input
              id="orden"
              name="orden"
              type="number"
              min={0}
              disabled={readOnly}
              defaultValue={defaults.orden}
              className="w-20 rounded-lg border border-border bg-card px-2 py-1 text-sm tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Bloque 2: Imagen del producto */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <h2 className="text-base font-semibold">Imagen del producto</h2>
        <div className="grid gap-5 md:grid-cols-12 items-start">
          <div className="md:col-span-4">
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border bg-white p-4">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt={defaults.titulo_es || "Vista previa"} className="max-h-full w-auto object-contain" />
              ) : (
                <span className="text-xs text-muted">Sin imagen asignada</span>
              )}
            </div>
          </div>

          <div className="space-y-4 md:col-span-8">
            <FormField
              label="Subir nueva imagen (Supabase Storage: store-media)"
              htmlFor="imagen_archivo"
              hint="WebP, JPG, PNG o AVIF · Máximo 5 MB. Reemplaza automáticamente la imagen principal."
            >
              <input
                id="imagen_archivo"
                name="imagen_archivo"
                type="file"
                accept="image/webp,image/jpeg,image/png,image/avif"
                disabled={readOnly}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setPreviewUrl(URL.createObjectURL(file));
                }}
                className={INPUT_CLASS}
              />
            </FormField>

            <FormField
              label="O indicar URL / ruta de imagen"
              htmlFor="imagen_principal"
              hint="Acepta rutas locales (/productos/...) o URLs HTTPS."
            >
              <input
                id="imagen_principal"
                name="imagen_principal"
                type="text"
                disabled={readOnly}
                defaultValue={defaults.imagen_principal}
                onChange={(e) => setPreviewUrl(e.target.value)}
                className={`${INPUT_CLASS} font-mono text-xs`}
                placeholder="/productos/powerstation-a2.webp"
              />
            </FormField>

            {defaults.id && defaults.imagen_principal && !readOnly && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-red-700 dark:text-red-400">
                <input type="checkbox" name="quitar_imagen" className="size-4" />
                <span>Eliminar imagen actual al guardar</span>
              </label>
            )}
          </div>
        </div>
      </section>

      {/* Bloque 3: Textos y especificaciones ES / EN */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <h2 className="text-base font-semibold">Descripción y ficha técnica (Español / Inglés)</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <FormField label="Subtítulo corto (ES)" htmlFor="subtitulo_es">
            <input id="subtitulo_es" name="subtitulo_es" disabled={readOnly} defaultValue={defaults.subtitulo_es} className={INPUT_CLASS} />
          </FormField>
          <FormField label="Subtítulo corto (EN)" htmlFor="subtitulo_en">
            <input id="subtitulo_en" name="subtitulo_en" disabled={readOnly} defaultValue={defaults.subtitulo_en} className={INPUT_CLASS} />
          </FormField>

          <FormField label="Descripción completa (ES)" htmlFor="descripcion_es">
            <textarea id="descripcion_es" name="descripcion_es" rows={4} disabled={readOnly} defaultValue={defaults.descripcion_es} className={INPUT_CLASS} />
          </FormField>
          <FormField label="Descripción completa (EN)" htmlFor="descripcion_en">
            <textarea id="descripcion_en" name="descripcion_en" rows={4} disabled={readOnly} defaultValue={defaults.descripcion_en} className={INPUT_CLASS} />
          </FormField>

          <FormField label="Especificaciones técnicas (ES)" htmlFor="especificaciones_es" hint="Una especificación por línea">
            <textarea
              id="especificaciones_es"
              name="especificaciones_es"
              rows={5}
              disabled={readOnly}
              defaultValue={defaults.especificaciones_es.join("\n")}
              className={`${INPUT_CLASS} font-mono text-xs`}
            />
          </FormField>
          <FormField label="Technical specifications (EN)" htmlFor="especificaciones_en" hint="One spec per line">
            <textarea
              id="especificaciones_en"
              name="especificaciones_en"
              rows={5}
              disabled={readOnly}
              defaultValue={defaults.especificaciones_en.join("\n")}
              className={`${INPUT_CLASS} font-mono text-xs`}
            />
          </FormField>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/tienda" className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium hover:bg-gt-surface">
          Volver al catálogo
        </Link>
        {!readOnly && (
          <SubmitButton pendingLabel="Guardando producto…">
            {defaults.id ? "Guardar cambios" : "Crear producto"}
          </SubmitButton>
        )}
      </div>
    </form>
  );
}
