import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs, selectOptions } from "@/lib/catalogs";
import { formatCLP, formatDate, formatDateTime } from "@/lib/format";
import { formatBytes } from "@/lib/documentos";
import { getResponsables } from "@/lib/people";
import { KpiCard } from "@/components/kpi-card";
import { StatusBadge } from "@/components/status-badge";
import { Tabs } from "@/components/tabs";
import { EmptyState } from "@/components/empty-state";
import { AvanceChart } from "./avance-chart";
import { QuitarDocumento, SubirDocumento } from "./documentos-forms";
import { AvanceItem, EtapaAcciones, ItemAcciones, NuevaEtapa, NuevoItem } from "./etapas-forms";
import { EliminarProyectoForm, ResumenForm, SeguimientoAcciones, SeguimientoForm } from "./ficha-forms";

export const metadata = { title: "Ficha de proyecto" };

const TABS = [
  { key: "seguimiento", label: "Seguimiento" },
  { key: "etapas", label: "Etapas y avance" },
  { key: "documentos", label: "Documentos" },
  { key: "resumen", label: "Resumen" },
];

export default async function ProyectoFichaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const { tab: tabParam } = await searchParams;
  const tab = TABS.some((t) => t.key === tabParam) ? (tabParam as string) : "seguimiento";

  const { supabase, canWrite, isAdmin, profile } = await getSessionProfile();
  const { status, serviceTypes, priorities, settings } = await getCatalogs();

  const { data: v, error: errV } = await supabase.from("v_projects").select("*").eq("id", id).maybeSingle();
  if (errV) throw new Error("No se pudo cargar el proyecto.");
  if (!v || !v.id || !v.client_id) notFound();

  const [proy, ocs, facturas, updates, perfiles, responsables, fasesRes, avanceRes, itemsRes, informeRes] = await Promise.all([
    supabase
      .from("projects")
      .select(
        "id, nombre, descripcion, tipo_servicio, prioridad, responsable_id, cotizacion_nro, cotizacion_fecha, plazo_oc_dias, purchase_order_id, probe_nro, estado_ejecucion, invoice_id, valor_neto, monto_manual, override_cotizacion, override_oc, override_probe, observaciones, esperando_a, esperando_motivo, proximo_paso, proximo_paso_fecha",
      )
      .eq("id", id)
      .single(),
    supabase.from("purchase_orders").select("id, numero").eq("client_id", v.client_id).order("numero"),
    supabase.from("invoices").select("id, numero").eq("client_id", v.client_id).order("created_at", { ascending: false }),
    supabase
      .from("project_updates")
      .select("id, fecha, resumen, detalle, traspaso_a, estado_despues, esperando_a, proximo_paso, created_by")
      .eq("project_id", id)
      .order("fecha", { ascending: false }),
    supabase.from("profiles").select("id, nombre, email"),
    getResponsables(),
    supabase.from("v_phase_progress").select("phase_id, nombre, orden, items, avance_pct").eq("project_id", id).order("orden"),
    supabase.from("v_project_progress").select("avance_pct, etapas, items").eq("project_id", id).maybeSingle(),
    tab === "etapas"
      ? supabase.from("v_items_avance").select("id, phase_id, descripcion, avance_pct").eq("project_id", id).order("created_at").order("id")
      : Promise.resolve(null),
    supabase.from("v_project_informe").select("*").eq("project_id", id).maybeSingle(),
  ]);
  if (proy.error || ocs.error || facturas.error || updates.error || perfiles.error || fasesRes.error || avanceRes.error || itemsRes?.error || informeRes.error) {
    throw new Error("No se pudo cargar el proyecto.");
  }
  const fases = fasesRes.data ?? [];
  const informe = informeRes.data;
  const avanceTotal = Number(avanceRes.data?.avance_pct ?? 0);
  const itemsAvance = (itemsRes?.data ?? []).flatMap((i) =>
    i.id ? [{ id: i.id, phase_id: i.phase_id, descripcion: i.descripcion ?? "", avance_pct: i.avance_pct ?? 0 }] : [],
  );

  const [docsRes, tiposRes] =
    tab === "documentos"
      ? await Promise.all([
          supabase
            .from("documents")
            .select("id, tipo, nombre, size_bytes, created_at, created_by")
            .eq("project_id", id)
            .is("deleted_at", null)
            .order("created_at", { ascending: false }),
          supabase.from("document_types").select("code, label, orden, activo").order("orden"),
        ])
      : [null, null];
  if (docsRes?.error || tiposRes?.error) throw new Error("No se pudieron cargar los documentos.");
  const tiposDoc = tiposRes?.data ?? [];

  const nombreDe = new Map((perfiles.data ?? []).map((p) => [p.id, p.nombre?.trim() || p.email]));
  const p = proy.data;
  const money = (n: number | null | undefined) => formatCLP(n ?? 0, settings.moneda);
  const opts = (o: { code: string; label: string }[]) => o.map((x) => ({ value: x.code, label: x.label }));
  const personas = responsables.map((r) => ({ value: r.id, label: r.nombre }));
  const ejecucion = status.list("estado_ejecucion").map((s) => ({ value: s.codigo, label: s.etiqueta }));
  const docEstados = status
    .list("estado_doc")
    .filter((s) => ["ok", "pendiente", "na"].includes(s.codigo))
    .map((s) => ({ value: s.codigo, label: s.etiqueta }));
  const etapa = (codigo: string | null) => <StatusBadge label={status.label("estado_doc", codigo)} tone={status.tone("estado_doc", codigo)} />;

  return (
    <div className="space-y-6">
      <header>
        <Link href="/proyectos" className="text-sm text-brand-text hover:underline">
          ← Proyectos
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">
            <span className="font-mono text-lg text-muted">{v.codigo}</span> {v.nombre}
          </h1>
          <StatusBadge label={status.label("estado_general", v.estado_general)} tone={status.tone("estado_general", v.estado_general)} />
        </div>
        <p className="mt-1 text-sm text-muted">
          <Link href={`/clientes/${v.client_id}`} className="text-brand-text hover:underline">
            {v.cliente_nombre}
          </Link>
          {" · "}
          {priorities.find((x) => x.code === v.prioridad)?.label ?? v.prioridad} · Responsable: {v.responsable_nombre ?? "sin asignar"}
        </p>
      </header>

      <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Valor total" value={money(v.valor_total)} hint={`Neto ${money(v.valor_neto)}`} />
        <KpiCard label="Por cobrar" value={money(v.monto_por_cobrar)} />
        <KpiCard label="Esperando a" value={v.esperando_a ?? "—"} hint={p.esperando_motivo ?? undefined} />
        <KpiCard
          label="Próximo paso"
          value={v.proximo_paso ?? "—"}
          hint={v.proximo_paso_fecha ? `${formatDate(v.proximo_paso_fecha)}${v.proximo_paso_vencido ? " · vencido" : ""}` : undefined}
        />
      </section>

      <section aria-label="Avance del proyecto" className="rounded-xl border border-border bg-card p-4">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Avance por etapa</h2>
          <p className="text-sm text-muted">
            Total: <span className="text-2xl font-semibold tabular-nums text-foreground">{avanceTotal}%</span>
            {" · "}
            {avanceRes.data?.items ?? 0} ítems
          </p>
        </div>
        {fases.length === 0 ? (
          <EmptyState title="Aún no hay etapas">
            Se crean al cargar el presupuesto o desde la pestaña «Etapas y avance».
          </EmptyState>
        ) : (
          <AvanceChart data={fases.map((f) => ({ nombre: f.nombre ?? "—", avance: Number(f.avance_pct ?? 0), items: f.items ?? 0 }))} />
        )}
      </section>

      {informe && (informe.items ?? 0) > 0 && (
        <section aria-label="Costos del informe de ejecución" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Costo previsto" value={money(informe.costo_previsto)} hint="Informe del Site, sin IVA" />
            <KpiCard label="Costo real" value={money(informe.costo_real)} />
            <KpiCard
              label="Real − previsto"
              value={money(informe.desviacion)}
              hint={(informe.desviacion ?? 0) <= 0 ? "Bajo lo previsto" : "Sobre lo previsto"}
            />
            <KpiCard
              label="Actividades"
              value={`${informe.actividades_terminadas ?? 0}/${informe.actividades ?? 0}`}
              hint={`${informe.actividades_atrasadas ?? 0} atrasadas`}
            />
          </div>
          <p className="text-xs text-muted">
            Mano de obra {money(informe.real_mano_obra)} · Materiales {money(informe.real_materiales)} · Gastos {money(informe.real_gastos)}
            {(informe.mo_sin_horas_reales ?? 0) > 0 && ` · ${informe.mo_sin_horas_reales} actividades sin horas reales (se asume el previsto)`}
            {(informe.gastos_sin_comprobante ?? 0) > 0 && ` · ${informe.gastos_sin_comprobante} gastos sin comprobante`}
          </p>
        </section>
      )}

      <Tabs basePath={`/proyectos/${id}`} items={TABS} active={tab} />

      {tab === "seguimiento" && (
        <section className="space-y-8">
          {canWrite && (
            <div className="rounded-xl border border-border bg-card p-4">
              <h2 className="mb-3 text-lg font-semibold">Registrar seguimiento</h2>
              <SeguimientoForm
                projectId={id}
                responsables={personas}
                ejecucion={ejecucion}
                vigente={{
                  esperando_a: p.esperando_a,
                  esperando_motivo: p.esperando_motivo,
                  proximo_paso: p.proximo_paso,
                  proximo_paso_fecha: p.proximo_paso_fecha,
                }}
              />
            </div>
          )}
          <div>
            <h2 className="mb-3 text-lg font-semibold">Historial</h2>
            {(updates.data ?? []).length === 0 ? (
              <p className="text-sm text-muted">Aún no hay seguimientos registrados.</p>
            ) : (
              <ol className="space-y-3">
                {(updates.data ?? []).map((u) => (
                  <li key={u.id} className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs text-muted">
                      {formatDateTime(u.fecha, settings.timezone)} · {u.created_by ? (nombreDe.get(u.created_by) ?? "—") : "—"}
                    </p>
                    <p className="mt-1 font-medium">{u.resumen}</p>
                    {u.detalle && <p className="mt-1 whitespace-pre-wrap text-sm">{u.detalle}</p>}
                    <p className="mt-2 flex flex-wrap gap-2 text-xs text-muted">
                      {u.traspaso_a && <span>Traspaso a {nombreDe.get(u.traspaso_a) ?? "—"}</span>}
                      {u.estado_despues && <span>Estado: {status.label("estado_ejecucion", u.estado_despues)}</span>}
                      {u.esperando_a && <span>Esperando a {u.esperando_a}</span>}
                      {u.proximo_paso && <span>Próximo paso: {u.proximo_paso}</span>}
                    </p>
                    {canWrite && (u.created_by === profile.id || isAdmin) && (
                      <SeguimientoAcciones id={u.id} projectId={id} resumen={u.resumen} detalle={u.detalle} />
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      )}

      {tab === "etapas" && (
        <section className="space-y-6">
          {canWrite && (
            <div className="rounded-xl border border-border bg-card p-4">
              <h2 className="mb-3 text-lg font-semibold">Agregar etapa</h2>
              <NuevaEtapa projectId={id} />
            </div>
          )}
          {fases.length === 0 && <EmptyState title="Aún no hay etapas ni ítems">Agrega una etapa para empezar a registrar avance.</EmptyState>}
          {fases.map((f) => {
            const delaEtapa = itemsAvance.filter((i) => i.phase_id === f.phase_id);
            return (
              <div key={f.phase_id ?? "sin-etapa"} className="rounded-xl border border-border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
                  <div>
                    <h3 className="font-semibold">{f.nombre}</h3>
                    <p className="text-xs text-muted">
                      {f.items} ítems · avance <span className="font-semibold tabular-nums text-foreground">{Number(f.avance_pct ?? 0)}%</span>
                    </p>
                  </div>
                  {canWrite && f.phase_id && <EtapaAcciones projectId={id} etapaId={f.phase_id} nombre={f.nombre ?? ""} vacia={delaEtapa.length === 0} />}
                </div>
                {delaEtapa.length > 0 && (
                  <ul className="divide-y divide-border">
                    {delaEtapa.map((i) => (
                      <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                        <div className="min-w-0 flex-1">
                          <p className="break-words font-medium">{i.descripcion}</p>
                          <div className="mt-1.5 h-2 w-full max-w-xs overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={i.avance_pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Avance de ${i.descripcion}`}>
                            <div className="h-full rounded-full bg-brand" style={{ width: `${i.avance_pct}%` }} />
                          </div>
                        </div>
                        {canWrite ? (
                          <div className="flex flex-wrap items-center gap-3">
                            <AvanceItem projectId={id} itemId={i.id} avance={i.avance_pct} />
                            <ItemAcciones
                              projectId={id}
                              itemId={i.id}
                              descripcion={i.descripcion}
                              etapaId={i.phase_id}
                              etapas={fases.filter((x) => x.phase_id).map((x) => ({ id: x.phase_id as string, nombre: x.nombre ?? "" }))}
                            />
                          </div>
                        ) : (
                          <span className="text-sm font-semibold tabular-nums">{i.avance_pct}%</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {canWrite && (
                  <div className="border-t border-border p-4">
                    <NuevoItem projectId={id} etapaId={f.phase_id} />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {tab === "documentos" && (
        <section className="space-y-8">
          {canWrite && (
            <div className="rounded-xl border border-border bg-card p-4">
              <h2 className="mb-3 text-lg font-semibold">Subir documento</h2>
              <SubirDocumento projectId={id} tipos={tiposDoc.filter((t) => t.activo).map((t) => ({ value: t.code, label: t.label }))} />
            </div>
          )}
          <div>
            <h2 className="mb-3 text-lg font-semibold">Documentos del proyecto</h2>
            {(docsRes?.data ?? []).length === 0 ? (
              <EmptyState title="Aún no hay documentos">Sube la cotización, la OC, el Probe u otros archivos del proyecto.</EmptyState>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {(docsRes?.data ?? []).map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <a href={`/proyectos/${id}/documentos/${d.id}`} className="break-words font-medium text-brand-text hover:underline">
                        {d.nombre}
                      </a>
                      <p className="mt-0.5 text-xs text-muted">
                        {tiposDoc.find((t) => t.code === d.tipo)?.label ?? d.tipo} · {formatBytes(d.size_bytes)} ·{" "}
                        {formatDateTime(d.created_at, settings.timezone)} · {d.created_by ? (nombreDe.get(d.created_by) ?? "—") : "—"}
                      </p>
                    </div>
                    {canWrite && <QuitarDocumento id={d.id} projectId={id} nombre={d.nombre} />}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {tab === "resumen" && (
        <section className="space-y-8">
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <span>Cotización: {etapa(v.est_cotizacion)}</span>
            <span>OC: {etapa(v.est_oc)}</span>
            <span>Ejecución: <StatusBadge label={status.label("estado_ejecucion", v.estado_ejecucion)} tone={status.tone("estado_ejecucion", v.estado_ejecucion)} /></span>
            <span>Probe: {etapa(v.est_probe)}</span>
            <span>Facturación: <StatusBadge label={status.label("estado_facturacion", v.est_facturacion)} tone={status.tone("estado_facturacion", v.est_facturacion)} /></span>
            {v.est_pago && <span>Pago: <StatusBadge label={status.label("estado_pago", v.est_pago)} tone={status.tone("estado_pago", v.est_pago)} /></span>}
          </div>
          {canWrite ? (
            <div className="rounded-xl border border-border bg-card p-4">
              <ResumenForm
                p={p}
                tipos={opts(selectOptions(serviceTypes, p.tipo_servicio))}
                prioridades={opts(selectOptions(priorities, p.prioridad))}
                responsables={personas}
                ocs={(ocs.data ?? []).map((o) => ({ value: o.id, label: o.numero }))}
                facturas={(facturas.data ?? []).map((f) => ({ value: f.id, label: f.numero ?? "Sin número" }))}
                ejecucion={ejecucion}
                docEstados={docEstados}
                calculados={{
                  cotizacion: status.label("estado_doc", v.est_cotizacion),
                  oc: status.label("estado_doc", v.est_oc),
                  probe: status.label("estado_doc", v.est_probe),
                }}
                netoTexto={`neto ${money(v.valor_neto)}, IVA ${money(v.iva)}, total ${money(v.valor_total)}`}
              />
            </div>
          ) : (
            <p className="text-sm text-muted">Tu rol es de solo lectura.</p>
          )}
          {isAdmin && (
            <div className="rounded-xl border border-st-bad/40 p-4">
              <EliminarProyectoForm id={id} codigo={v.codigo ?? ""} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
