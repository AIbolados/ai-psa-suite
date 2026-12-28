import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { formatCLP, formatDate } from "@/lib/format";
import { getResponsables } from "@/lib/people";
import { filtrarProyectos, ordenarProyectos, type FilaProyecto, type FiltrosProyecto } from "@/lib/proyectos-lista";
import { DataTable } from "@/components/data-table";
import { INPUT_CLASS } from "@/components/form-field";
import { StatusBadge } from "@/components/status-badge";

export const metadata = { title: "Proyectos" };

type SP = { anio?: string; cliente?: string; estado?: string; prioridad?: string; responsable?: string; q?: string; vencidos?: string };

export default async function ProyectosPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { supabase, canWrite } = await getSessionProfile();
  const { status, priorities, settings } = await getCatalogs();
  const responsables = await getResponsables();

  const { data, error } = await supabase
    .from("v_projects")
    .select(
      "id, codigo, nombre, anio, client_id, cliente_nombre, estado_general, prioridad, responsable_id, responsable_nombre, esperando_a, proximo_paso, proximo_paso_fecha, proximo_paso_vencido, ultimo_seguimiento, ultima_actividad, valor_total",
    );
  if (error) throw new Error("No se pudieron cargar los proyectos.");
  const todos = data as FilaProyecto[];

  const anios = [...new Set(todos.map((r) => r.anio).filter((a): a is number => a !== null))].sort((a, b) => b - a);
  const clientes = [...new Map(todos.filter((r) => r.client_id).map((r) => [r.client_id!, r.cliente_nombre ?? "—"])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], "es"),
  );
  const estados = status.list("estado_general");

  // Cada filtro solo se aplica si su valor es uno de los existentes (evita valores arbitrarios en la URL).
  const f: FiltrosProyecto = {
    anio: anios.includes(Number(sp.anio)) ? Number(sp.anio) : undefined,
    cliente: clientes.some(([id]) => id === sp.cliente) ? sp.cliente : undefined,
    estado: estados.some((e) => e.codigo === sp.estado) ? sp.estado : undefined,
    prioridad: priorities.some((p) => p.code === sp.prioridad) ? sp.prioridad : undefined,
    responsable: responsables.some((p) => p.id === sp.responsable) ? sp.responsable : undefined,
    q: (sp.q ?? "").slice(0, 100),
    vencidos: sp.vencidos === "1",
  };
  const hayFiltro = Object.values(f).some((v) => v !== undefined && v !== "" && v !== false);
  const prioLabel = new Map(priorities.map((p) => [p.code, p.label]));
  const filas = ordenarProyectos(filtrarProyectos(todos, f), new Map(priorities.map((p) => [p.code, p.orden])));

  const sel = (name: string, label: string, opts: { v: string; l: string }[], val?: string | number) => (
    <label className="text-xs font-medium text-muted">
      {label}
      <select name={name} defaultValue={val ?? ""} className={`${INPUT_CLASS} mt-1 block`}>
        <option value="">Todos</option>
        {opts.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Proyectos</h1>
          <p className="mt-1 text-sm text-muted">{filas.length} de {todos.length} proyectos</p>
        </div>
        {canWrite && (
          <Link href="/proyectos/nuevo" className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-gt-green-dark">
            Nuevo proyecto
          </Link>
        )}
      </header>

      <form method="get" role="search" className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium text-muted">
          Buscar
          <input name="q" defaultValue={f.q} placeholder="Código o nombre" className={`${INPUT_CLASS} mt-1 block`} />
        </label>
        {sel("anio", "Año", anios.map((a) => ({ v: String(a), l: String(a) })), f.anio)}
        {sel("cliente", "Cliente", clientes.map(([v, l]) => ({ v, l })), f.cliente)}
        {sel("estado", "Estado", estados.map((e) => ({ v: e.codigo, l: e.etiqueta })), f.estado)}
        {sel("prioridad", "Prioridad", priorities.map((p) => ({ v: p.code, l: p.label })), f.prioridad)}
        {sel("responsable", "Responsable", responsables.map((p) => ({ v: p.id, l: p.nombre })), f.responsable)}
        <label className="flex items-center gap-2 pb-2.5 text-sm">
          <input type="checkbox" name="vencidos" value="1" defaultChecked={f.vencidos} /> Solo pasos vencidos
        </label>
        <button type="submit" className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-gt-green-dark">
          Filtrar
        </button>
        {hayFiltro && (
          <Link href="/proyectos" className="py-2 text-sm text-brand-text underline">
            Limpiar
          </Link>
        )}
      </form>

      <DataTable
        rows={filas}
        rowKey={(p) => p.id!}
        emptyTitle={hayFiltro ? "Ningún proyecto coincide con los filtros" : "Aún no hay proyectos"}
        columns={[
          {
            header: "Proyecto",
            cell: (p) => (
              <>
                <Link href={`/proyectos/${p.id}`} className="font-medium text-brand-text hover:underline">
                  {p.codigo}
                </Link>
                <span className="block">{p.nombre}</span>
                <span className="block text-xs text-muted">{p.cliente_nombre}</span>
              </>
            ),
          },
          {
            header: "Estado",
            cell: (p) => <StatusBadge label={status.label("estado_general", p.estado_general)} tone={status.tone("estado_general", p.estado_general)} />,
          },
          { header: "Prioridad", cell: (p) => prioLabel.get(p.prioridad ?? "") ?? "—" },
          { header: "Responsable", cell: (p) => p.responsable_nombre ?? "—" },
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
          { header: "Valor total", numeric: true, cell: (p) => formatCLP(p.valor_total ?? 0, settings.moneda) },
        ]}
      />
    </div>
  );
}
