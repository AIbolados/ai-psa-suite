import Link from "next/link";
import { CalendarClock, FolderKanban, Target } from "lucide-react";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { formatDate, todayISO } from "@/lib/format";
import { esEtapaAbierta } from "@/lib/leads/schemas";

type Pendiente = { key: string; href: string; tipo: "proyecto" | "lead"; titulo: string; paso: string; fecha: string; esperando: string | null };

const MAX_VISIBLES = 8;

/** Próximos pasos vencidos o para hoy (proyectos y leads abiertos), el más atrasado primero. */
export async function PendientesHoy() {
  const { supabase } = await getSessionProfile();
  const { settings } = await getCatalogs();
  const hoy = todayISO(settings.timezone);

  const [proy, leads] = await Promise.all([
    supabase
      .from("v_projects")
      .select("id, codigo, nombre, cliente_nombre, estado_general, proximo_paso, proximo_paso_fecha, esperando_a")
      .lte("proximo_paso_fecha", hoy)
      .neq("estado_general", "pagado")
      .limit(200),
    supabase
      .from("leads")
      .select("id, nombre, empresa, etapa, proximo_paso, proximo_paso_fecha")
      .is("deleted_at", null)
      .lte("proximo_paso_fecha", hoy)
      .limit(200),
  ]);
  if (proy.error || leads.error) {
    return <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted">No se pudieron cargar los pendientes.</p>;
  }

  const items: Pendiente[] = [
    ...(proy.data ?? [])
      .filter((p) => p.id && p.proximo_paso_fecha)
      .map((p) => ({
        key: `p${p.id}`,
        href: `/proyectos/${p.id}`,
        tipo: "proyecto" as const,
        titulo: `${p.codigo} · ${p.cliente_nombre ?? p.nombre ?? ""}`,
        paso: p.proximo_paso || p.nombre || "Sin descripción",
        fecha: p.proximo_paso_fecha!,
        esperando: p.esperando_a,
      })),
    ...(leads.data ?? [])
      .filter((l) => l.proximo_paso_fecha && esEtapaAbierta(l.etapa))
      .map((l) => ({
        key: `l${l.id}`,
        href: `/leads/${l.id}`,
        tipo: "lead" as const,
        titulo: l.empresa ? `${l.nombre} · ${l.empresa}` : l.nombre,
        paso: l.proximo_paso || "Hacer seguimiento",
        fecha: l.proximo_paso_fecha!,
        esperando: null,
      })),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha));

  return (
    <section aria-labelledby="pendientes-h" className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <CalendarClock size={20} className="text-brand-text" aria-hidden />
        <h2 id="pendientes-h" className="text-lg font-semibold">
          Pendientes para hoy
        </h2>
        {items.length > 0 && <span className="rounded-full bg-st-warn/10 px-2 py-0.5 text-xs font-semibold text-st-warn">{items.length}</span>}
      </div>

      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nada vencido ni agendado para hoy.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.slice(0, MAX_VISIBLES).map((it) => {
            const Icono = it.tipo === "proyecto" ? FolderKanban : Target;
            const vencido = it.fecha < hoy;
            return (
              <li key={it.key}>
                <Link href={it.href} className="flex items-start gap-3 rounded-lg px-1 py-3 transition hover:bg-gt-surface dark:hover:bg-white/5">
                  <Icono size={18} className="mt-0.5 shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{it.paso}</span>
                    <span className="block truncate text-sm text-muted">
                      {it.titulo}
                      {it.esperando ? ` · esperando a ${it.esperando}` : ""}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${vencido ? "bg-st-bad/10 text-st-bad" : "bg-brand/10 text-brand-text"}`}
                  >
                    {vencido ? `Vencido ${formatDate(it.fecha)}` : "Hoy"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > MAX_VISIBLES && <p className="mt-2 text-sm text-muted">Y {items.length - MAX_VISIBLES} más.</p>}
    </section>
  );
}
