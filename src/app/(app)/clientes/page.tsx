import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { formatCLP, formatDateTime } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { INPUT_CLASS } from "@/components/form-field";
import { StatusBadge } from "@/components/status-badge";

export const metadata = { title: "Clientes" };

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { supabase, canWrite } = await getSessionProfile();
  const { settings } = await getCatalogs();
  const { q } = await searchParams;
  const termino = (q ?? "").replace(/[%_,()]/g, "").trim().slice(0, 100);

  let query = supabase.from("v_client_overview").select("*").order("nombre");
  if (termino) query = query.ilike("nombre", `%${termino}%`);
  const { data, error } = await query;
  if (error) throw new Error("No se pudieron cargar los clientes.");
  const rows = (data ?? []).filter((c): c is typeof c & { client_id: string } => c.client_id !== null);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Clientes</h1>
          <p className="mt-1 text-sm text-muted">Cada cliente reúne sus proyectos, órdenes de compra y facturas.</p>
        </div>
        {canWrite && (
          <Link href="/clientes/nuevo" className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-gt-green-dark">
            Nuevo cliente
          </Link>
        )}
      </header>

      <form method="get" className="flex gap-2" role="search">
        <input name="q" defaultValue={termino} placeholder="Buscar por nombre" aria-label="Buscar cliente" className={`${INPUT_CLASS} max-w-xs`} />
        <button type="submit" className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-gt-surface">
          Buscar
        </button>
        {termino && (
          <Link href="/clientes" className="self-center text-sm text-brand-text underline">
            Limpiar
          </Link>
        )}
      </form>

      <DataTable
        rows={rows}
        rowKey={(c) => c.client_id}
        emptyTitle={termino ? "Ningún cliente coincide con la búsqueda" : "Aún no hay clientes"}
        columns={[
          {
            header: "Cliente",
            cell: (c) => (
              <Link href={`/clientes/${c.client_id}`} className="font-medium text-brand-text hover:underline">
                {c.nombre}
              </Link>
            ),
          },
          { header: "Proyectos", numeric: true, cell: (c) => c.proyectos ?? 0 },
          { header: "Abiertos", numeric: true, cell: (c) => c.proyectos_abiertos ?? 0 },
          { header: "Valor total", numeric: true, cell: (c) => formatCLP(c.valor_total ?? 0, settings.moneda) },
          { header: "Por cobrar", numeric: true, cell: (c) => formatCLP(c.monto_por_cobrar ?? 0, settings.moneda) },
          {
            header: "Pasos vencidos",
            numeric: true,
            cell: (c) => ((c.pasos_vencidos ?? 0) > 0 ? <StatusBadge label={String(c.pasos_vencidos)} tone="bad" /> : "0"),
          },
          { header: "Última actividad", cell: (c) => formatDateTime(c.ultima_actividad, settings.timezone) },
        ]}
      />
    </div>
  );
}
