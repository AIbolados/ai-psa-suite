import Link from "next/link";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { getResponsables } from "@/lib/people";
import { formatDateTime } from "@/lib/format";
import { etiqueta, getCanales } from "@/lib/leads/catalogos";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { marcarAlertaLeida } from "../actions";
import { MensajeForm } from "../[id]/ficha-forms";

export const metadata = { title: "Bandeja de leads" };

export default async function BandejaPage({ searchParams }: { searchParams: Promise<{ lead?: string }> }) {
  const { supabase, canWrite } = await getSessionProfile();
  const { status, settings } = await getCatalogs();
  const [canales, responsables] = await Promise.all([getCanales(), getResponsables()]);
  const { lead } = await searchParams;

  const [convs, alertas] = await Promise.all([
    supabase
      .from("leads")
      .select("id, nombre, empresa, canal, etapa, ultimo_contacto_at")
      .is("deleted_at", null)
      .not("ultimo_contacto_at", "is", null)
      .order("ultimo_contacto_at", { ascending: false })
      .limit(100),
    supabase.from("lead_alerts").select("id, tipo, mensaje, created_at, lead_id, leads(nombre)").eq("leida", false).order("created_at", { ascending: false }).limit(20),
  ]);
  if (convs.error || alertas.error) throw new Error("No se pudo cargar la bandeja.");
  const lista = convs.data ?? [];

  const seleccionado = z.string().uuid().safeParse(lead).success ? lista.find((l) => l.id === lead) ?? null : lista[0] ?? null;
  const mensajes = seleccionado
    ? await supabase.from("lead_messages").select("id, direccion, canal, contenido, autor_id, created_at").eq("lead_id", seleccionado.id).order("created_at")
    : null;
  if (mensajes?.error) throw new Error("No se pudieron cargar los mensajes.");

  const persona = (id: string | null) => responsables.find((r) => r.id === id)?.nombre ?? "Usuario";

  return (
    <div className="space-y-6">
      <header>
        <Link href="/leads" className="text-sm text-brand-text hover:underline">← Leads</Link>
        <h1 className="mt-1 text-2xl font-semibold">Bandeja</h1>
        <p className="mt-1 text-sm text-muted">Conversaciones con prospectos, de la más reciente a la más antigua.</p>
      </header>

      {(alertas.data ?? []).length > 0 && (
        <section aria-labelledby="alertas-h" className="space-y-2 rounded-xl border border-st-warn/40 bg-st-warn/10 p-4">
          <h2 id="alertas-h" className="text-sm font-semibold">Alertas pendientes ({alertas.data?.length})</h2>
          <ul className="space-y-1.5 text-sm">
            {(alertas.data ?? []).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <Link href={`/leads/${a.lead_id}`} className="font-medium text-brand-text hover:underline">{a.leads?.nombre ?? "Lead"}</Link>
                  {": "}{a.mensaje}
                  <span className="text-xs text-muted"> · {formatDateTime(a.created_at, settings.timezone)}</span>
                </span>
                {canWrite && (
                  <form action={marcarAlertaLeida}>
                    <input type="hidden" name="id" value={a.id} />
                    <button type="submit" className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-card">Marcar leída</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {lista.length === 0 ? (
        <EmptyState title="Aún no hay conversaciones">Los mensajes entrantes aparecen aquí cuando llegan por la ingesta (web, Chatwoot…) o al registrar uno en la ficha del lead.</EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <nav aria-label="Conversaciones" className="max-h-[70vh] space-y-1.5 overflow-y-auto">
            {lista.map((l) => (
              <Link
                key={l.id}
                href={`/leads/bandeja?lead=${l.id}`}
                aria-current={seleccionado?.id === l.id ? "page" : undefined}
                className={`block rounded-lg border p-3 text-sm ${seleccionado?.id === l.id ? "border-brand bg-brand/10" : "border-border bg-card hover:bg-gt-surface/60"}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium">{l.nombre}</span>
                  <StatusBadge label={status.label("lead_etapa", l.etapa)} tone={status.tone("lead_etapa", l.etapa)} />
                </span>
                <span className="block text-xs text-muted">
                  {l.empresa ? `${l.empresa} · ` : ""}{etiqueta(canales, l.canal)} · {formatDateTime(l.ultimo_contacto_at, settings.timezone)}
                </span>
              </Link>
            ))}
          </nav>

          {seleccionado && (
            <section aria-labelledby="conv-h" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="conv-h" className="text-lg font-semibold">{seleccionado.nombre}</h2>
                <Link href={`/leads/${seleccionado.id}`} className="text-sm text-brand-text hover:underline">Abrir ficha</Link>
              </div>
              <ul className="space-y-2">
                {(mensajes?.data ?? []).map((m) => (
                  <li key={m.id} className={`max-w-[85%] rounded-lg border p-3 text-sm ${m.direccion === "entrante" ? "border-border bg-card" : m.direccion === "saliente" ? "ml-auto border-brand/30 bg-brand/10" : "border-dashed border-border bg-gt-surface/50"}`}>
                    <p className="text-xs text-muted">
                      {m.direccion === "entrante" ? seleccionado.nombre : m.direccion === "saliente" ? persona(m.autor_id) : `Interno · ${persona(m.autor_id)}`}
                      {m.canal ? ` · ${etiqueta(canales, m.canal)}` : ""} · {formatDateTime(m.created_at, settings.timezone)}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">{m.contenido}</p>
                  </li>
                ))}
              </ul>
              {canWrite && <MensajeForm leadId={seleccionado.id} canales={canales.filter((c) => c.activo)} />}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
