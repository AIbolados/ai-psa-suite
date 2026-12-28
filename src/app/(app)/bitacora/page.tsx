import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { formatDateTime, todayISO } from "@/lib/format";
import { cargarContexto } from "@/lib/bitacora/servidor";
import { EmptyState } from "@/components/empty-state";
import { PendientesHoy } from "../pendientes-hoy";
import { BitacoraCliente } from "./bitacora-cliente";

export const metadata = { title: "Bitácora" };

type Registro = { key: string; fecha: string; href: string; titulo: string; texto: string };

const fechaEn = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

export default async function BitacoraPage() {
  const { supabase, profile, canWrite } = await getSessionProfile();
  const { settings } = await getCatalogs();
  const tz = settings.timezone;
  const hoy = todayISO(tz);
  const desde = new Date(Date.now() - 36 * 3600 * 1000).toISOString();

  const [ctx, updates, notas] = await Promise.all([
    cargarContexto(supabase),
    supabase
      .from("project_updates")
      .select("id, created_at, resumen, project_id, projects(codigo, nombre)")
      .eq("created_by", profile.id)
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("lead_events")
      .select("id, created_at, detalle, lead_id, leads(nombre, empresa)")
      .eq("actor_id", profile.id)
      .eq("tipo", "nota")
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  // Solo lo registrado hoy en la zona horaria de la empresa.
  const registrosHoy: Registro[] = [
    ...(updates.data ?? []).map((u) => ({
      key: `u${u.id}`,
      fecha: u.created_at,
      href: `/proyectos/${u.project_id}`,
      titulo: u.projects ? `${u.projects.codigo} · ${u.projects.nombre}` : "Proyecto",
      texto: u.resumen,
    })),
    ...(notas.data ?? []).map((n) => {
      const d = n.detalle as { texto?: unknown } | null;
      const texto = typeof d?.texto === "string" ? (d.texto.split("\n")[0] ?? "") : "Nota";
      return {
        key: `n${n.id}`,
        fecha: n.created_at,
        href: `/leads/${n.lead_id}`,
        titulo: n.leads ? (n.leads.empresa ? `${n.leads.nombre} · ${n.leads.empresa}` : n.leads.nombre) : "Lead",
        texto,
      };
    }),
  ]
    .filter((r) => fechaEn(r.fecha, tz) === hoy)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Bitácora</h1>
        <p className="mt-1 text-muted">Cuenta lo que hiciste hoy con tus palabras. La IA lo ordena por proyecto y tú lo revisas antes de guardar.</p>
      </header>

      {canWrite ? (
        <BitacoraCliente
          proyectos={ctx.proyectos.map((p) => ({
            id: p.id,
            etiqueta: `${p.codigo} · ${p.cliente ? `${p.cliente} — ` : ""}${p.nombre}`,
            cliente: p.cliente,
            estado: p.estado,
            esperando_a: p.esperando_a,
            esperando_motivo: p.esperando_motivo,
            proximo_paso: p.proximo_paso,
            proximo_paso_fecha: p.proximo_paso_fecha,
          }))}
          leads={ctx.leads.map((l) => {
            const base = l.empresa && l.empresa.toLowerCase() !== l.nombre.toLowerCase() ? `${l.nombre} · ${l.empresa}` : l.nombre;
            const tema = (l.asunto || l.resumen || "").replace(/\s+/g, " ").trim().slice(0, 65);
            return {
              id: l.id,
              etiqueta: tema ? `${base} — ${tema}` : base,
              empresa: l.empresa ?? l.nombre,
              etapa: l.etapa,
              proximo_paso: l.proximo_paso,
              proximo_paso_fecha: l.proximo_paso_fecha,
            };
          })}
          clientes={ctx.clientes ?? []}
        />
      ) : (
        <EmptyState title="Tu usuario es de solo lectura">Pide a un administrador permiso de escritura para usar la bitácora.</EmptyState>
      )}

      <PendientesHoy />

      <section aria-labelledby="hoy-h" className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 id="hoy-h" className="text-lg font-semibold">
          Lo que registraste hoy
        </h2>
        {registrosHoy.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Todavía no hay registros hoy.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {registrosHoy.map((r) => (
              <li key={r.key}>
                <Link href={r.href} className="block rounded-lg px-1 py-3 transition hover:bg-gt-surface dark:hover:bg-white/5">
                  <span className="block text-sm text-muted">
                    {formatDateTime(r.fecha, tz)} · {r.titulo}
                  </span>
                  <span className="block">{r.texto}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
