import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { formatCLP, formatDate, formatDateTime, todayISO } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { KpiCard } from "@/components/kpi-card";
import { StatusBadge } from "@/components/status-badge";
import {
  ActivoButton,
  EditarClienteForm,
  EliminarClienteForm,
  FacturaForm,
  OcForm,
  PagoForm,
  RevertirPagoForm,
} from "./ficha-forms";

export const metadata = { title: "Ficha de cliente" };

export default async function ClienteFichaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const { supabase, canWrite, isAdmin } = await getSessionProfile();
  const { status, settings } = await getCatalogs();

  const [cliente, resumen, proyectos, ocs, facturas, leads] = await Promise.all([
    supabase
      .from("clients")
      .select("id, nombre, rut, contacto_nombre, contacto_email, contacto_telefono, notas, activo")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase.from("v_client_overview").select("*").eq("client_id", id).maybeSingle(),
    supabase
      .from("v_projects")
      .select(
        "id, codigo, nombre, estado_general, esperando_a, proximo_paso, proximo_paso_fecha, proximo_paso_vencido, ultimo_seguimiento, valor_total",
      )
      .eq("client_id", id)
      .order("ultima_actividad", { ascending: false }),
    supabase.from("purchase_orders").select("id, numero, fecha, notas").eq("client_id", id).order("created_at", { ascending: false }),
    supabase
      .from("invoices")
      .select("id, numero, fecha, estado_pago, fecha_pago")
      .eq("client_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("leads").select("id, nombre, etapa, servicio, created_at").eq("client_id", id).is("deleted_at", null).order("created_at", { ascending: false }),
  ]);
  if (cliente.error || proyectos.error || ocs.error || facturas.error || leads.error) throw new Error("No se pudo cargar la ficha del cliente.");
  if (!cliente.data) notFound();

  const c = cliente.data;
  const r = resumen.data;
  const money = (n: number | null | undefined) => formatCLP(n ?? 0, settings.moneda);
  const hoy = todayISO(settings.timezone);

  return (
    <div className="space-y-8">
      <header>
        <Link href="/clientes" className="text-sm text-brand-text hover:underline">
          ← Clientes
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{c.nombre}</h1>
          {!c.activo && <StatusBadge label="Inactivo" tone="neutral" />}
        </div>
        <p className="mt-1 text-sm text-muted">
          {[c.rut, c.contacto_nombre, c.contacto_email, c.contacto_telefono].filter(Boolean).join(" · ") || "Sin datos de contacto"}
        </p>
      </header>

      <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard label="Proyectos" value={String(r?.proyectos ?? 0)} hint={`${r?.proyectos_abiertos ?? 0} abiertos`} />
        <KpiCard label="Valor total" value={money(r?.valor_total)} />
        <KpiCard label="Por cobrar" value={money(r?.monto_por_cobrar)} />
        <KpiCard label="Pasos vencidos" value={String(r?.pasos_vencidos ?? 0)} />
        <KpiCard label="Última actividad" value={formatDateTime(r?.ultima_actividad, settings.timezone)} />
      </section>

      {(leads.data ?? []).length > 0 && (
        <section aria-labelledby="leads-h">
          <h2 id="leads-h" className="mb-3 text-lg font-semibold">Leads de origen</h2>
          <DataTable
            rows={leads.data ?? []}
            rowKey={(l) => l.id}
            columns={[
              { header: "Lead", cell: (l) => <Link href={`/leads/${l.id}`} className="font-medium text-brand-text hover:underline">{l.nombre}</Link> },
              { header: "Etapa", cell: (l) => <StatusBadge label={status.label("lead_etapa", l.etapa)} tone={status.tone("lead_etapa", l.etapa)} /> },
              { header: "Creado", cell: (l) => formatDateTime(l.created_at, settings.timezone) },
            ]}
          />
        </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Proyectos</h2>
          {canWrite && (
            <Link
              href={`/proyectos/nuevo?cliente=${c.id}`}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-gt-green-dark"
            >
              Nuevo proyecto
            </Link>
          )}
        </div>
        <DataTable
          rows={proyectos.data ?? []}
          rowKey={(p) => p.id!}
          emptyTitle="Este cliente aún no tiene proyectos"
          columns={[
            {
              header: "Proyecto",
              cell: (p) => (
                <Link href={`/proyectos/${p.id}`} className="font-medium text-brand-text hover:underline">
                  {p.codigo} · {p.nombre}
                </Link>
              ),
            },
            {
              header: "Estado",
              cell: (p) => <StatusBadge label={status.label("estado_general", p.estado_general)} tone={status.tone("estado_general", p.estado_general)} />,
            },
            { header: "Esperando a", cell: (p) => p.esperando_a ?? "—" },
            {
              header: "Próximo paso",
              cell: (p) =>
                p.proximo_paso ? (
                  <span className={p.proximo_paso_vencido ? "font-medium text-st-bad" : ""}>
                    {p.proximo_paso}
                    {p.proximo_paso_fecha && ` (${formatDate(p.proximo_paso_fecha)})`}
                  </span>
                ) : (
                  "—"
                ),
            },
            { header: "Último seguimiento", cell: (p) => p.ultimo_seguimiento ?? "—" },
            { header: "Valor total", numeric: true, cell: (p) => money(p.valor_total) },
          ]}
        />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Órdenes de compra</h2>
        <DataTable
          rows={ocs.data ?? []}
          rowKey={(o) => o.id}
          emptyTitle="Sin órdenes de compra"
          columns={[
            { header: "Número", cell: (o) => <span className="font-medium">{o.numero}</span> },
            { header: "Fecha", cell: (o) => formatDate(o.fecha) },
            { header: "Notas", cell: (o) => o.notas ?? "—" },
            ...(canWrite
              ? [
                  {
                    header: "Editar",
                    cell: (o: { id: string; numero: string; fecha: string | null; notas: string | null }) => (
                      <details>
                        <summary className="cursor-pointer text-sm text-brand-text">Editar</summary>
                        <div className="mt-3 min-w-[28rem]">
                          <OcForm clientId={c.id} oc={o} />
                        </div>
                      </details>
                    ),
                  },
                ]
              : []),
          ]}
        />
        {canWrite && (
          <div className="rounded-xl border border-border bg-card p-4">
            <OcForm clientId={c.id} />
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Facturas</h2>
        <DataTable
          rows={facturas.data ?? []}
          rowKey={(f) => f.id}
          emptyTitle="Sin facturas"
          columns={[
            { header: "Número", cell: (f) => <span className="font-medium">{f.numero ?? "Sin número"}</span> },
            { header: "Fecha", cell: (f) => formatDate(f.fecha) },
            {
              header: "Pago",
              cell: (f) => (
                <StatusBadge label={status.label("estado_pago", f.estado_pago)} tone={status.tone("estado_pago", f.estado_pago)} />
              ),
            },
            { header: "Fecha de pago", cell: (f) => formatDate(f.fecha_pago) },
            ...(canWrite
              ? [
                  {
                    header: "Acción",
                    cell: (f: { id: string; estado_pago: string }) =>
                      f.estado_pago === "pagado" ? (
                        <RevertirPagoForm id={f.id} clientId={c.id} />
                      ) : (
                        <PagoForm id={f.id} clientId={c.id} hoy={hoy} />
                      ),
                  },
                ]
              : []),
          ]}
        />
        {canWrite && (
          <div className="rounded-xl border border-border bg-card p-4">
            <FacturaForm clientId={c.id} />
          </div>
        )}
      </section>

      {canWrite && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Datos del cliente</h2>
          <div className="rounded-xl border border-border bg-card p-4">
            <EditarClienteForm cliente={c} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <ActivoButton id={c.id} activo={c.activo} />
            {isAdmin && <EliminarClienteForm id={c.id} nombre={c.nombre} />}
          </div>
        </section>
      )}
      {!canWrite && c.notas && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Notas</h2>
          <p className="whitespace-pre-wrap text-sm">{c.notas}</p>
        </section>
      )}
    </div>
  );
}
