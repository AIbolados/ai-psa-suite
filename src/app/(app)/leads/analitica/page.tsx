import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { etiqueta, getCanales } from "@/lib/leads/catalogos";
import { contarPor, conversionPorClave, resumenUso, serieDiaria, tasaConversion } from "@/lib/leads/analitica";
import { DataTable } from "@/components/data-table";
import { KpiCard } from "@/components/kpi-card";

export const metadata = { title: "Analítica de leads" };

const DIAS = 30;
const MAX_FILAS = 5000;
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

function Barras({ filas }: { filas: { etiqueta: string; total: number }[] }) {
  const max = Math.max(1, ...filas.map((f) => f.total));
  return (
    <ul className="space-y-1.5">
      {filas.map((f) => (
        <li key={f.etiqueta} className="grid grid-cols-[9rem_1fr_2.5rem] items-center gap-2 text-sm">
          <span className="truncate" title={f.etiqueta}>{f.etiqueta}</span>
          <span className="h-2 rounded bg-gt-surface" aria-hidden>
            <span className="block h-2 rounded bg-brand" style={{ width: `${(f.total / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums">{f.total}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function AnaliticaLeadsPage() {
  const { supabase } = await getSessionProfile();
  const { status, serviceTypes, settings } = await getCatalogs();
  const canales = await getCanales();
  const desde = new Date(Date.now() - DIAS * 24 * 3600 * 1000).toISOString();

  const [leadsRes, usoRes] = await Promise.all([
    supabase.from("leads").select("created_at, etapa, canal, servicio, score").is("deleted_at", null).order("created_at", { ascending: false }).limit(MAX_FILAS),
    supabase.from("lead_llm_usage").select("proveedor, modelo, ok, tokens_entrada, tokens_salida, latencia_ms").gte("created_at", desde).limit(MAX_FILAS),
  ]);
  if (leadsRes.error || usoRes.error) throw new Error("No se pudo cargar la analítica.");
  const leads = leadsRes.data ?? [];
  const recientes = leads.filter((l) => l.created_at >= desde);

  const serie = serieDiaria(recientes.map((l) => l.created_at), DIAS, settings.timezone);
  const maxDia = Math.max(1, ...serie.map((s) => s.total));
  const porEtapa = status.list("lead_etapa").map((e) => ({ etiqueta: e.etiqueta, total: leads.filter((l) => l.etapa === e.codigo).length }));
  const porCanal = conversionPorClave(leads, (l) => l.canal);
  const porServicio = contarPor(leads, (l) => l.servicio);
  const uso = resumenUso(usoRes.data ?? []);
  const scoreMedio = leads.length > 0 ? Math.round(leads.reduce((s, l) => s + l.score, 0) / leads.length) : null;

  return (
    <div className="space-y-8">
      <header>
        <Link href="/leads" className="text-sm text-brand-text hover:underline">← Leads</Link>
        <h1 className="mt-1 text-2xl font-semibold">Analítica de leads</h1>
        <p className="mt-1 text-sm text-muted">Basada en los {leads.length} leads registrados{leads.length >= MAX_FILAS ? ` (se consideran los ${MAX_FILAS} más recientes)` : ""}.</p>
      </header>

      <section aria-label="Resumen" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Leads totales" value={String(leads.length)} />
        <KpiCard label={`Nuevos (${DIAS} días)`} value={String(recientes.length)} />
        <KpiCard label="Conversión" value={pct(tasaConversion(leads))} hint="ganados / (ganados + descartados)" />
        <KpiCard label="Puntaje medio" value={scoreMedio === null ? "—" : String(scoreMedio)} />
      </section>

      <section aria-labelledby="serie-h" className="space-y-3">
        <h2 id="serie-h" className="text-lg font-semibold">Leads por día (últimos {DIAS} días)</h2>
        <div className="flex h-32 items-end gap-0.5 rounded-xl border border-border bg-card p-3" role="img" aria-label={`Leads nuevos por día, máximo ${maxDia}`}>
          {serie.map((s) => (
            <span key={s.dia} title={`${s.dia}: ${s.total}`} className="flex-1 rounded-t bg-brand/80" style={{ height: `${Math.max(2, (s.total / maxDia) * 100)}%`, opacity: s.total === 0 ? 0.2 : 1 }} />
          ))}
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="etapa-h" className="space-y-3">
          <h2 id="etapa-h" className="text-lg font-semibold">Embudo por etapa</h2>
          <Barras filas={porEtapa} />
        </section>
        <section aria-labelledby="serv-h" className="space-y-3">
          <h2 id="serv-h" className="text-lg font-semibold">Por servicio</h2>
          <Barras filas={porServicio.map((s) => ({ etiqueta: etiqueta(serviceTypes, s.clave), total: s.total }))} />
        </section>
      </div>

      <section aria-labelledby="canal-h" className="space-y-3">
        <h2 id="canal-h" className="text-lg font-semibold">Canales y conversión</h2>
        <DataTable
          rows={porCanal}
          rowKey={(c) => c.clave}
          emptyTitle="Aún no hay leads"
          columns={[
            { header: "Canal", cell: (c) => etiqueta(canales, c.clave) },
            { header: "Leads", numeric: true, cell: (c) => c.total },
            { header: "Conversión", numeric: true, cell: (c) => pct(c.conversion) },
          ]}
        />
      </section>

      <section aria-labelledby="ia-h" className="space-y-3">
        <h2 id="ia-h" className="text-lg font-semibold">Consumo de IA (últimos {DIAS} días)</h2>
        <DataTable
          rows={uso}
          rowKey={(u) => u.proveedor}
          emptyTitle="Sin llamadas a IA registradas"
          columns={[
            { header: "Proveedor", cell: (u) => u.proveedor },
            { header: "Llamadas", numeric: true, cell: (u) => u.llamadas },
            { header: "Éxito", numeric: true, cell: (u) => pct(u.exito) },
            { header: "Tokens", numeric: true, cell: (u) => u.tokens.toLocaleString("es-CL") },
            { header: "Latencia media", numeric: true, cell: (u) => (u.latenciaMedia === null ? "—" : `${u.latenciaMedia} ms`) },
          ]}
        />
      </section>
    </div>
  );
}
