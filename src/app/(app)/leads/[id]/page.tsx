import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { getResponsables } from "@/lib/people";
import { formatDate, formatDateTime } from "@/lib/format";
import { etiqueta, getCanales, toneScore } from "@/lib/leads/catalogos";
import { describirEvento } from "@/lib/leads/timeline";
import { StatusBadge } from "@/components/status-badge";
import { LeadForm } from "../lead-form";
import { actualizarLead, moverEtapa } from "../actions";
import { AnalizarForm, ConvertirForm, EliminarLeadForm, MensajeForm, NotaForm } from "./ficha-forms";

export const metadata = { title: "Ficha de lead" };

type Sugerido = { nombre?: string; descripcion?: string; prioridad?: string };

export default async function LeadFichaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const { supabase, canWrite, isAdmin } = await getSessionProfile();
  const { status, serviceTypes, settings } = await getCatalogs();
  const [canales, responsables] = await Promise.all([getCanales(), getResponsables()]);

  const [lead, mensajes, eventos] = await Promise.all([
    supabase.from("leads").select("*").eq("id", id).is("deleted_at", null).maybeSingle(),
    supabase.from("lead_messages").select("id, direccion, canal, contenido, autor_id, created_at").eq("lead_id", id).order("created_at"),
    supabase.from("lead_events").select("id, tipo, detalle, actor, actor_id, created_at").eq("lead_id", id).order("created_at", { ascending: false }).limit(100),
  ]);
  if (lead.error || mensajes.error || eventos.error) throw new Error("No se pudo cargar el lead.");
  if (!lead.data) notFound();
  const l = lead.data;

  const cliente = l.client_id
    ? (await supabase.from("clients").select("id, nombre").eq("id", l.client_id).maybeSingle()).data
    : null;

  const persona = (pid: string | null | undefined) => responsables.find((r) => r.id === pid)?.nombre ?? "Usuario";
  const etapas = status.list("lead_etapa");
  const ia = (l.ia ?? {}) as { origen?: string; justificacion?: string; proyecto_sugerido?: Sugerido; requiere_humano?: boolean; motivo_humano?: string | null; analizado_en?: string };
  const sugerido = ia.proyecto_sugerido;

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <Link href="/leads" className="text-sm text-brand-text hover:underline">← Leads</Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">{l.nombre}</h1>
            <p className="mt-1 text-sm text-muted">
              {[l.empresa, etiqueta(serviceTypes, l.servicio), etiqueta(canales, l.canal)].filter(Boolean).join(" · ")}
              {" · Creado "}{formatDateTime(l.created_at, settings.timezone)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={status.label("lead_etapa", l.etapa)} tone={status.tone("lead_etapa", l.etapa)} />
            <StatusBadge label={`Puntaje ${l.score}`} tone={toneScore(l.score)} />
            <StatusBadge label={status.label("lead_sentimiento", l.sentimiento)} tone={status.tone("lead_sentimiento", l.sentimiento)} />
          </div>
        </div>
        {canWrite && (
          <form action={moverEtapa} className="flex flex-wrap items-center gap-2 text-sm">
            <input type="hidden" name="id" value={l.id} />
            <label htmlFor="etapa" className="font-medium">Mover a</label>
            <select id="etapa" name="etapa" defaultValue={l.etapa} className="rounded-lg border border-border bg-card px-3 py-2">
              {etapas.map((e) => (
                <option key={e.codigo} value={e.codigo}>{e.etiqueta}</option>
              ))}
            </select>
            <button type="submit" className="rounded-lg border border-border px-3 py-2 font-medium hover:bg-gt-surface">Cambiar etapa</button>
          </form>
        )}
      </header>

      {ia.requiere_humano && (
        <p role="status" className="rounded-lg border border-st-warn/40 bg-st-warn/10 px-4 py-3 text-sm">
          <strong>Atención humana recomendada:</strong> {ia.motivo_humano ?? "revisa este lead."}
        </p>
      )}

      <section aria-labelledby="cliente-h" className="rounded-xl border border-border bg-card p-5">
        <h2 id="cliente-h" className="text-lg font-semibold">Cliente y proyecto</h2>
        {cliente ? (
          <p className="mt-2 text-sm">
            Convertido el {formatDateTime(l.convertido_at, settings.timezone)} en el cliente{" "}
            <Link href={`/clientes/${cliente.id}`} className="font-medium text-brand-text hover:underline">{cliente.nombre}</Link>.
            {sugerido?.nombre && (
              <>
                {" "}Proyecto sugerido: <strong>{sugerido.nombre}</strong>.{" "}
                <Link href="/proyectos/nuevo" className="text-brand-text underline">Crear proyecto</Link>
              </>
            )}
          </p>
        ) : (
          <div className="mt-3 space-y-4">
            {sugerido?.nombre && (
              <p className="text-sm">
                <strong>Proyecto sugerido por la IA:</strong> {sugerido.nombre}
                {sugerido.prioridad ? ` (prioridad ${sugerido.prioridad})` : ""}
                {sugerido.descripcion ? ` — ${sugerido.descripcion}` : ""}
              </p>
            )}
            {canWrite ? <ConvertirForm leadId={l.id} /> : <p className="text-sm text-muted">Aún no es cliente.</p>}
          </div>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-8">
          <section aria-labelledby="datos-h" className="space-y-4">
            <h2 id="datos-h" className="text-lg font-semibold">Datos del lead</h2>
            {canWrite ? (
              <LeadForm
                action={actualizarLead}
                lead={{
                  id: l.id, nombre: l.nombre, empresa: l.empresa, email: l.email, telefono: l.telefono, rut: l.rut,
                  canal: l.canal, servicio: l.servicio, asunto: l.asunto, mensaje: l.mensaje, presupuesto: l.presupuesto,
                  score: l.score, responsable_id: l.responsable_id, proximo_paso: l.proximo_paso, proximo_paso_fecha: l.proximo_paso_fecha,
                }}
                canales={canales.filter((c) => c.activo || c.code === l.canal)}
                servicios={serviceTypes.filter((s) => s.activo || s.code === l.servicio)}
                responsables={responsables}
                etiquetaBoton="Guardar cambios"
              />
            ) : (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Correo</dt><dd>{l.email ?? "—"}</dd></div>
                <div><dt className="text-muted">Teléfono</dt><dd>{l.telefono ?? "—"}</dd></div>
                <div><dt className="text-muted">RUT</dt><dd>{l.rut ?? "—"}</dd></div>
                <div><dt className="text-muted">Responsable</dt><dd>{l.responsable_id ? persona(l.responsable_id) : "Sin asignar"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-muted">Consulta</dt><dd className="whitespace-pre-wrap">{l.mensaje ?? "—"}</dd></div>
              </dl>
            )}
            {l.resumen && (
              <p className="rounded-lg bg-gt-surface/60 p-3 text-sm"><strong>Resumen:</strong> {l.resumen}</p>
            )}
            {l.proximo_paso_fecha && <p className="text-xs text-muted">Próximo paso: {formatDate(l.proximo_paso_fecha)}</p>}
          </section>

          <section aria-labelledby="conv-h" className="space-y-4">
            <h2 id="conv-h" className="text-lg font-semibold">Conversación</h2>
            {(mensajes.data ?? []).length === 0 ? (
              <p className="text-sm text-muted">Aún no hay mensajes.</p>
            ) : (
              <ul className="space-y-2">
                {(mensajes.data ?? []).map((m) => (
                  <li key={m.id} className={`max-w-[85%] rounded-lg border p-3 text-sm ${m.direccion === "entrante" ? "border-border bg-card" : m.direccion === "saliente" ? "ml-auto border-brand/30 bg-brand/10" : "border-dashed border-border bg-gt-surface/50"}`}>
                    <p className="text-xs text-muted">
                      {m.direccion === "entrante" ? l.nombre : m.direccion === "saliente" ? persona(m.autor_id) : `Interno · ${persona(m.autor_id)}`}
                      {m.canal ? ` · ${etiqueta(canales, m.canal)}` : ""} · {formatDateTime(m.created_at, settings.timezone)}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">{m.contenido}</p>
                  </li>
                ))}
              </ul>
            )}
            {canWrite && <MensajeForm leadId={l.id} canales={canales.filter((c) => c.activo)} />}
          </section>
        </div>

        <aside className="space-y-8">
          {canWrite && (
            <section aria-labelledby="ia-h" className="space-y-3">
              <h2 id="ia-h" className="text-lg font-semibold">Análisis</h2>
              {ia.justificacion && <p className="text-sm text-muted">{ia.justificacion}</p>}
              {ia.analizado_en && (
                <p className="text-xs text-muted">{ia.origen === "ia" ? "IA" : "Clasificación automática"} · {formatDateTime(ia.analizado_en, settings.timezone)}</p>
              )}
              <AnalizarForm leadId={l.id} />
            </section>
          )}

          {canWrite && (
            <section aria-labelledby="nota-h" className="space-y-3">
              <h2 id="nota-h" className="text-lg font-semibold">Notas</h2>
              <NotaForm leadId={l.id} />
            </section>
          )}

          <section aria-labelledby="hist-h" className="space-y-3">
            <h2 id="hist-h" className="text-lg font-semibold">Historial</h2>
            <ol className="space-y-3">
              {(eventos.data ?? []).map((e) => {
                const d = describirEvento(e, { etapa: (c) => status.label("lead_etapa", c), persona });
                return (
                  <li key={e.id} className="border-l-2 border-border pl-3 text-sm">
                    <p className="font-medium">{d.titulo}</p>
                    {d.texto && <p className="whitespace-pre-wrap text-muted">{d.texto}</p>}
                    <p className="text-xs text-muted">
                      {e.actor === "usuario" ? persona(e.actor_id) : e.actor === "ia" ? "IA" : e.actor === "webhook" ? "Entrada automática" : "Sistema"} · {formatDateTime(e.created_at, settings.timezone)}
                    </p>
                  </li>
                );
              })}
            </ol>
          </section>

          {isAdmin && <EliminarLeadForm leadId={l.id} />}
        </aside>
      </div>
    </div>
  );
}
