import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { getResponsables } from "@/lib/people";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import type { Tone } from "@/lib/status";
import { esEtapaAbierta } from "@/lib/leads/schemas";
import { etiqueta, getCanales, toneScore } from "@/lib/leads/catalogos";
import { diasDesde, resumenTarjeta, siguienteEtapa, textoAvance } from "@/lib/leads/embudo";
import { DataTable } from "@/components/data-table";
import { INPUT_CLASS } from "@/components/form-field";
import { KpiCard } from "@/components/kpi-card";
import { StatusBadge } from "@/components/status-badge";
import { avanzarEtapa, moverEtapa } from "./actions";

export const metadata = { title: "Leads" };

const LIMITE = 500;

// Clases completas y estáticas (Tailwind solo genera las que ve escritas).
const ACENTO: Record<Tone, string> = {
  ok: "bg-st-ok",
  info: "bg-brand",
  warn: "bg-st-warn",
  bad: "bg-st-bad",
  neutral: "bg-st-neutral",
};

type Params = { q?: string; vista?: string; canal?: string };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, canWrite } = await getSessionProfile();
  const { status, serviceTypes, settings } = await getCatalogs();
  const [canales, responsables] = await Promise.all([getCanales(), getResponsables()]);
  const { q, vista, canal } = await searchParams;
  const termino = (q ?? "").replace(/[%_,()\\]/g, "").trim().slice(0, 100);
  const esLista = vista === "lista";
  const canalActivo = canales.some((c) => c.code === canal) ? (canal as string) : null;

  let query = supabase
    .from("leads")
    .select("id, nombre, empresa, canal, etapa, servicio, score, sentimiento, presupuesto, resumen, mensaje, responsable_id, client_id, ultimo_contacto_at, created_at, proximo_paso_fecha, asunto")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(LIMITE);
  if (termino) query = query.or(`nombre.ilike.%${termino}%,empresa.ilike.%${termino}%,email.ilike.%${termino}%,asunto.ilike.%${termino}%`);
  const { data, error } = await query;
  if (error) throw new Error("No se pudieron cargar los leads.");
  const todos = data ?? [];
  const leads = canalActivo ? todos.filter((l) => l.canal === canalActivo) : todos;

  const hoy = todayISO(settings.timezone);
  const ahora = Date.now();
  const nombreResp = (id: string | null) => responsables.find((r) => r.id === id)?.nombre ?? "Sin asignar";
  const abiertos = leads.filter((l) => esEtapaAbierta(l.etapa));
  const ganados = leads.filter((l) => l.etapa === "ganado").length;
  const descartados = leads.filter((l) => l.etapa === "descartado").length;
  const conversion = ganados + descartados > 0 ? Math.round((ganados / (ganados + descartados)) * 100) : null;
  const vencidos = abiertos.filter((l) => l.proximo_paso_fecha && l.proximo_paso_fecha < hoy).length;
  const sinResponsable = abiertos.filter((l) => !l.responsable_id).length;
  const etapas = status.list("lead_etapa");
  const codigosEtapa = etapas.map((e) => e.codigo);

  // Pestañas: canales activos más cualquier canal inactivo que aún tenga leads.
  const conteoCanal = new Map<string, number>();
  for (const l of todos) conteoCanal.set(l.canal, (conteoCanal.get(l.canal) ?? 0) + 1);
  const pestanas = canales.filter((c) => c.activo || (conteoCanal.get(c.code) ?? 0) > 0);

  const href = (cambios: Partial<Params>) => {
    const p = new URLSearchParams();
    const v = cambios.vista ?? (esLista ? "lista" : "embudo");
    const c = "canal" in cambios ? cambios.canal : canalActivo;
    p.set("vista", v);
    if (termino) p.set("q", termino);
    if (c) p.set("canal", c);
    return `/leads?${p.toString()}`;
  };
  const pestanaClase = (activa: boolean) =>
    `flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium ${activa ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "text-muted hover:text-foreground"}`;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-semibold">
            Embudo de leads
            <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-semibold text-brand-text">Hub central</span>
          </h1>
          <p className="mt-1 text-sm text-muted">Gestión comercial y avance de etapas. Al ganar un lead se convierte en cliente y desde ahí en proyecto.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href="/leads/bandeja" className="rounded-lg border border-border px-3 py-2 font-medium hover:bg-gt-surface">Bandeja</Link>
          <Link href="/leads/analitica" className="rounded-lg border border-border px-3 py-2 font-medium hover:bg-gt-surface">Analítica</Link>
          {canWrite && (
            <Link href="/leads/nuevo" className="rounded-lg bg-brand px-4 py-2 font-semibold text-white hover:bg-gt-green-dark">Nuevo lead</Link>
          )}
        </div>
      </header>

      <section aria-label="Resumen" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Leads abiertos" value={String(abiertos.length)} />
        <KpiCard label="Conversión" value={conversion === null ? "—" : `${conversion}%`} hint={`${ganados} ganados · ${descartados} descartados`} />
        <KpiCard label="Próximo paso vencido" value={String(vencidos)} />
        <KpiCard label="Sin responsable" value={String(sinResponsable)} />
      </section>

      <nav aria-label="Canal" className="overflow-x-auto pb-1">
        <div className="flex w-max gap-1 rounded-xl border border-border bg-gt-surface/60 p-1">
          <Link href={href({ canal: undefined })} aria-current={!canalActivo ? "page" : undefined} className={pestanaClase(!canalActivo)}>
            Todos los leads
            <span className="rounded-full bg-gt-surface px-2 py-0.5 text-xs tabular-nums">{todos.length}</span>
          </Link>
          {pestanas.map((c) => (
            <Link key={c.code} href={href({ canal: c.code })} aria-current={canalActivo === c.code ? "page" : undefined} className={pestanaClase(canalActivo === c.code)}>
              {c.label}
              <span className="rounded-full bg-gt-surface px-2 py-0.5 text-xs tabular-nums">{conteoCanal.get(c.code) ?? 0}</span>
            </Link>
          ))}
        </div>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Vista" className="flex gap-1 rounded-lg border border-border p-1 text-sm">
          <Link href={href({ vista: "embudo" })} aria-current={!esLista ? "page" : undefined} className={`rounded-md px-3 py-1.5 font-medium ${!esLista ? "bg-brand text-white" : "text-muted hover:text-foreground"}`}>Embudo</Link>
          <Link href={href({ vista: "lista" })} aria-current={esLista ? "page" : undefined} className={`rounded-md px-3 py-1.5 font-medium ${esLista ? "bg-brand text-white" : "text-muted hover:text-foreground"}`}>Lista</Link>
        </nav>
        <form method="get" className="flex gap-2" role="search">
          <input type="hidden" name="vista" value={esLista ? "lista" : "embudo"} />
          {canalActivo && <input type="hidden" name="canal" value={canalActivo} />}
          <input name="q" defaultValue={termino} placeholder="Buscar nombre, empresa, correo, asunto" aria-label="Buscar lead" className={`${INPUT_CLASS} w-64`} />
          <button type="submit" className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-gt-surface">Buscar</button>
          {termino && (
            <Link href={`/leads?vista=${esLista ? "lista" : "embudo"}${canalActivo ? `&canal=${encodeURIComponent(canalActivo)}` : ""}`} className="self-center text-sm text-brand-text underline">Limpiar</Link>
          )}
        </form>
      </div>

      {todos.length >= LIMITE && (
        <p role="status" className="text-xs text-muted">Se muestran los {LIMITE} leads más recientes. Usa la búsqueda para acotar.</p>
      )}

      {esLista ? (
        <DataTable
          rows={leads}
          rowKey={(l) => l.id}
          emptyTitle={termino || canalActivo ? "Ningún lead coincide con el filtro" : "Aún no hay leads"}
          columns={[
            { header: "Lead", cell: (l) => (
              <Link href={`/leads/${l.id}`} className="font-medium text-brand-text hover:underline">{l.nombre}{l.empresa ? ` · ${l.empresa}` : ""}</Link>
            ) },
            { header: "Etapa", cell: (l) => <StatusBadge label={status.label("lead_etapa", l.etapa)} tone={status.tone("lead_etapa", l.etapa)} /> },
            { header: "Servicio", cell: (l) => etiqueta(serviceTypes, l.servicio) },
            { header: "Canal", cell: (l) => etiqueta(canales, l.canal) },
            { header: "Sentimiento", cell: (l) => <StatusBadge label={status.label("lead_sentimiento", l.sentimiento)} tone={status.tone("lead_sentimiento", l.sentimiento)} /> },
            { header: "Puntaje", numeric: true, cell: (l) => <StatusBadge label={String(l.score)} tone={toneScore(l.score)} /> },
            { header: "Presupuesto", cell: (l) => l.presupuesto ?? "—" },
            { header: "Responsable", cell: (l) => nombreResp(l.responsable_id) },
            { header: "Próximo paso", cell: (l) => (l.proximo_paso_fecha ? formatDate(l.proximo_paso_fecha) : "—") },
            { header: "Último contacto", cell: (l) => formatDateTime(l.ultimo_contacto_at, settings.timezone) },
          ]}
        />
      ) : (
        <section aria-label="Embudo" className="overflow-x-auto pb-2">
          <div className="grid min-w-max auto-cols-[18rem] grid-flow-col items-start gap-3">
            {etapas.map((e) => {
              const col = leads.filter((l) => l.etapa === e.codigo);
              const tono = status.tone("lead_etapa", e.codigo);
              return (
                <div key={e.codigo} className="flex min-h-[28rem] flex-col overflow-hidden rounded-xl border border-border bg-gt-surface/40">
                  <div className={`h-1 w-full ${ACENTO[tono]}`} aria-hidden />
                  <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
                    <h2 className="text-xs font-semibold uppercase tracking-wide">{e.etiqueta}</h2>
                    <span className="rounded-full border border-border bg-card px-2 py-0.5 text-xs font-semibold tabular-nums">{col.length}</span>
                  </div>
                  <ul className="flex-1 space-y-2.5 p-2.5">
                    {col.map((l) => {
                      const destino = canWrite ? siguienteEtapa(l.etapa, codigosEtapa) : null;
                      const resumen = resumenTarjeta(l);
                      const dias = diasDesde(l.ultimo_contacto_at ?? l.created_at, ahora);
                      const vencido = !!l.proximo_paso_fecha && esEtapaAbierta(l.etapa) && l.proximo_paso_fecha < hoy;
                      return (
                        <li key={l.id} className="group relative space-y-2 rounded-lg border border-border bg-card p-3 text-sm transition hover:border-brand/60 hover:shadow-md">
                          <div className="flex items-start justify-between gap-2">
                            {/* Enlace extendido: toda la tarjeta abre la ficha; los controles quedan por encima (z-10). */}
                            <Link href={`/leads/${l.id}`} className="font-semibold leading-snug text-foreground after:absolute after:inset-0 after:rounded-lg group-hover:text-brand-text">
                              {l.nombre}
                            </Link>
                            <StatusBadge label={String(l.score)} tone={toneScore(l.score)} />
                          </div>
                          {l.empresa && <p className="-mt-1 text-xs text-muted">{l.empresa}</p>}
                          <p className="truncate rounded-md border border-border bg-gt-surface/60 px-2 py-1 text-xs font-medium text-muted">
                            {etiqueta(serviceTypes, l.servicio)} · {etiqueta(canales, l.canal)}
                          </p>
                          {l.client_id && (
                            <span className="inline-flex items-center gap-1.5 rounded-md bg-st-ok/10 px-2 py-0.5 text-xs font-semibold text-st-ok">
                              <span className="h-1.5 w-1.5 rounded-full bg-st-ok" aria-hidden />
                              Cliente ERP
                            </span>
                          )}
                          {resumen && <p className="line-clamp-2 text-xs leading-relaxed text-muted">{resumen}</p>}
                          <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
                            <StatusBadge label={status.label("lead_sentimiento", l.sentimiento)} tone={status.tone("lead_sentimiento", l.sentimiento)} />
                            {l.presupuesto ? (
                              <span className="truncate font-medium text-st-ok" title={l.presupuesto}>{l.presupuesto}</span>
                            ) : (
                              <span className="text-muted">{dias === null ? "—" : dias === 0 ? "Hoy" : `Hace ${dias} d`}</span>
                            )}
                          </div>
                          <p className="text-xs text-muted">
                            {nombreResp(l.responsable_id)}
                            {l.proximo_paso_fecha && esEtapaAbierta(l.etapa) && (
                              <span className={vencido ? " font-medium text-st-bad" : ""}> · {formatDate(l.proximo_paso_fecha)}</span>
                            )}
                          </p>
                          <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                            <span className="text-xs font-semibold text-muted group-hover:text-brand-text">Abrir ficha →</span>
                            {destino && (
                              <form action={avanzarEtapa} className="relative z-10">
                                <input type="hidden" name="id" value={l.id} />
                                <button
                                  type="submit"
                                  title={`${textoAvance(l.etapa)} a ${status.label("lead_etapa", destino)}`}
                                  className="rounded-md border border-brand/30 bg-brand/10 px-2.5 py-1 text-xs font-semibold text-brand-text hover:bg-brand/20"
                                >
                                  {textoAvance(l.etapa)} →
                                </button>
                              </form>
                            )}
                          </div>
                          {canWrite && (
                            <details className="relative z-10 text-xs">
                              <summary className="cursor-pointer text-muted hover:text-foreground">Cambiar a otra etapa</summary>
                              <form action={moverEtapa} className="mt-1.5 flex gap-1.5">
                                <input type="hidden" name="id" value={l.id} />
                                <select name="etapa" defaultValue={l.etapa} aria-label={`Etapa de ${l.nombre}`} className="min-w-0 flex-1 rounded-md border border-border bg-card px-1.5 py-1 text-xs">
                                  {etapas.map((x) => (
                                    <option key={x.codigo} value={x.codigo}>{x.etiqueta}</option>
                                  ))}
                                </select>
                                <button type="submit" className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-gt-surface">Mover</button>
                              </form>
                            </details>
                          )}
                        </li>
                      );
                    })}
                    {col.length === 0 && (
                      <li className="rounded-lg border border-dashed border-border px-2 py-10 text-center text-xs text-muted">Sin leads en esta etapa</li>
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
