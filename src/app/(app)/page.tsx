import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { contarPorEstado, filtrar, requierenAccion, resumenPorCliente, resumir, type DashProject } from "@/lib/dashboard";
import { formatCLP, formatDate, todayISO } from "@/lib/format";
import { esEtapaAbierta } from "@/lib/leads/schemas";
import type { Tone } from "@/lib/status";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { KpiCard } from "@/components/kpi-card";
import { StatusBadge } from "@/components/status-badge";
import { INPUT_CLASS } from "@/components/form-field";
import { EstadoChart } from "./estado-chart";
import { PendientesHoy } from "./pendientes-hoy";

export const metadata = { title: "Dashboard" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TONE_COLOR: Record<Tone, string> = {
  ok: "var(--st-ok)",
  info: "var(--brand)",
  warn: "var(--st-warn)",
  bad: "var(--st-bad)",
  neutral: "var(--st-neutral)",
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string; cliente?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, canWrite } = await getSessionProfile();
  const { status, settings } = await getCatalogs();

  const { data, error } = await supabase
    .from("v_projects")
    .select(
      "id, codigo, nombre, anio, client_id, cliente_nombre, estado_general, estado_ejecucion, valor_total, monto_por_cobrar, proximo_paso, proximo_paso_fecha, proximo_paso_vencido, esperando_a, est_oc, ultima_actividad, hoy",
    )
    .order("codigo");
  if (error) throw new Error("No se pudieron cargar los proyectos.");
  const todos = data as DashProject[];

  // Resumen del embudo comercial (independiente de los filtros de proyectos).
  const leadsRes = await supabase.from("leads").select("etapa, created_at, proximo_paso_fecha").is("deleted_at", null).limit(5000);
  if (leadsRes.error) throw new Error("No se pudieron cargar los leads.");
  const leadsAbiertos = (leadsRes.data ?? []).filter((l) => esEtapaAbierta(l.etapa));
  const hoyLeads = todayISO(settings.timezone);
  const hace7 = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const leadsNuevos7 = (leadsRes.data ?? []).filter((l) => l.created_at >= hace7).length;
  const leadsVencidos = leadsAbiertos.filter((l) => l.proximo_paso_fecha && l.proximo_paso_fecha < hoyLeads).length;

  const anios = [...new Set(todos.map((r) => r.anio).filter((a): a is number => a !== null))].sort((a, b) => b - a);
  const clientes = [...new Map(todos.filter((r) => r.client_id).map((r) => [r.client_id!, r.cliente_nombre ?? "—"])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], "es"),
  );
  const anio = anios.includes(Number(sp.anio)) ? Number(sp.anio) : undefined;
  const clienteId = sp.cliente && UUID.test(sp.cliente) && clientes.some(([id]) => id === sp.cliente) ? sp.cliente : undefined;

  const rows = filtrar(todos, { anio, clienteId });
  const kpi = resumir(rows);
  const porEstado = contarPorEstado(rows, status.list("estado_general").map((s) => s.codigo)).map((e) => ({
    label: status.label("estado_general", e.codigo),
    cantidad: e.cantidad,
    color: TONE_COLOR[status.tone("estado_general", e.codigo)],
  }));
  const porCliente = resumenPorCliente(rows);
  const acciones = requierenAccion(rows);
  const money = (n: number) => formatCLP(n, settings.moneda);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard de seguimiento</h1>
          <p className="mt-1 text-sm text-muted">Estado de la cartera de proyectos.</p>
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <Link href="/clientes/nuevo" className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-gt-surface">
              Nuevo cliente
            </Link>
            <Link href="/proyectos/nuevo" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-gt-green-dark">
              Nuevo proyecto
            </Link>
          </div>
        )}
        <form className="flex flex-wrap items-end gap-3" method="get">
          <label className="text-xs font-medium text-muted">
            Año
            <select name="anio" defaultValue={anio ?? ""} className={`${INPUT_CLASS} mt-1 block`}>
              <option value="">Todos</option>
              {anios.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-muted">
            Cliente
            <select name="cliente" defaultValue={clienteId ?? ""} className={`${INPUT_CLASS} mt-1 block`}>
              <option value="">Todos</option>
              {clientes.map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:opacity-90">
            Filtrar
          </button>
          {(anio || clienteId) && (
            <Link href="/" className="py-2 text-sm text-brand-text underline">
              Limpiar
            </Link>
          )}
        </form>
      </header>

      <PendientesHoy />

      {todos.length === 0 ? (
        <EmptyState title="Aún no hay proyectos">
          {canWrite ? "Crea un cliente y su primer proyecto para ver los indicadores." : "Tu usuario es de solo lectura: pide a un administrador que cargue proyectos."}
        </EmptyState>
      ) : (
        <>
          <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard label="Proyectos" value={String(kpi.proyectos)} />
            <KpiCard label="Cartera" value={money(kpi.cartera)} hint="Valor total con IVA" />
            <KpiCard label="Por cobrar" value={money(kpi.porCobrar)} hint="Facturado sin pagar" />
            <KpiCard label="Pagado" value={money(kpi.pagado)} />
            <KpiCard label="Listos para facturar" value={String(kpi.listos.cantidad)} hint={money(kpi.listos.monto)} />
          </section>

          <section aria-labelledby="leads-h" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="leads-h" className="text-lg font-semibold">Leads</h2>
              <Link href="/leads" className="text-sm text-brand-text hover:underline">Ver embudo</Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <KpiCard label="Leads abiertos" value={String(leadsAbiertos.length)} />
              <KpiCard label="Nuevos (7 días)" value={String(leadsNuevos7)} />
              <KpiCard label="Próximo paso vencido" value={String(leadsVencidos)} />
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="mb-2 text-lg font-semibold">Proyectos por estado</h2>
            {porEstado.length === 0 ? <EmptyState title="Sin proyectos con los filtros elegidos" /> : <EstadoChart data={porEstado} />}
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold">Requiere acción</h2>
            {acciones.length === 0 ? (
              <EmptyState title="Nada pendiente de atención" />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {acciones.map((a) => (
                  <div key={a.key} className="rounded-xl border border-border bg-card p-4">
                    <h3 className="mb-2 flex items-center justify-between text-sm font-semibold">
                      {a.titulo}
                      <span className="rounded-full bg-st-bad/10 px-2 py-0.5 text-xs text-st-bad">{a.total}</span>
                    </h3>
                    <ul className="divide-y divide-border text-sm">
                      {a.items.map((p) => (
                        <li key={p.id} className="py-2">
                          <Link href={`/proyectos/${p.id}`} className="font-medium text-brand-text hover:underline">
                            {p.codigo}
                          </Link>{" "}
                          · {p.nombre}
                          <span className="block text-xs text-muted">
                            {p.cliente_nombre}
                            {p.proximo_paso && ` — ${p.proximo_paso}${p.proximo_paso_fecha ? ` (${formatDate(p.proximo_paso_fecha)})` : ""}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {a.total > a.items.length && <p className="mt-2 text-xs text-muted">Mostrando {a.items.length} de {a.total}.</p>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold">Por cliente</h2>
            <DataTable
              rows={porCliente}
              rowKey={(c) => c.clienteId}
              emptyTitle="Sin clientes con los filtros elegidos"
              columns={[
                {
                  header: "Cliente",
                  cell: (c) => (
                    <Link href={`/clientes/${c.clienteId}`} className="font-medium text-brand-text hover:underline">
                      {c.nombre}
                    </Link>
                  ),
                },
                { header: "Proyectos", numeric: true, cell: (c) => c.proyectos },
                { header: "Valor total", numeric: true, cell: (c) => money(c.valorTotal) },
                { header: "Por cobrar", numeric: true, cell: (c) => money(c.porCobrar) },
                {
                  header: "Pasos vencidos",
                  numeric: true,
                  cell: (c) => (c.vencidos > 0 ? <StatusBadge label={String(c.vencidos)} tone="bad" /> : "0"),
                },
              ]}
            />
          </section>
        </>
      )}
    </div>
  );
}
