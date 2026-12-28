import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { getCatalogs, selectOptions } from "@/lib/catalogs";
import { getResponsables } from "@/lib/people";
import { ProyectoForm } from "./proyecto-form";

export const metadata = { title: "Nuevo proyecto" };

export default async function NuevoProyectoPage({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const { supabase, canWrite } = await getSessionProfile();
  if (!canWrite) notFound();
  const { cliente } = await searchParams;
  const { serviceTypes, priorities } = await getCatalogs();
  const responsables = await getResponsables();

  const { data, error } = await supabase.from("clients").select("id, nombre").eq("activo", true).is("deleted_at", null).order("nombre");
  if (error) throw new Error("No se pudieron cargar los clientes.");
  const clientes = (data ?? []).map((c) => ({ value: c.id, label: c.nombre }));
  const clienteInicial = clientes.some((c) => c.value === cliente) ? (cliente as string) : "";

  const toOpts = (o: { code: string; label: string }[]) => o.map((x) => ({ value: x.code, label: x.label }));
  const prios = selectOptions(priorities);

  return (
    <div className="space-y-6">
      <header>
        <Link href="/proyectos" className="text-sm text-brand-text hover:underline">
          ← Proyectos
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">Nuevo proyecto</h1>
        <p className="mt-1 text-sm text-muted">El código (GT-AAAA-NNN) se asigna automáticamente.</p>
      </header>
      {clientes.length === 0 ? (
        <p className="text-sm">
          Primero crea un cliente en{" "}
          <Link href="/clientes/nuevo" className="text-brand-text underline">
            Clientes → Nuevo cliente
          </Link>
          .
        </p>
      ) : (
        <ProyectoForm
          clientes={clientes}
          clienteInicial={clienteInicial}
          tipos={toOpts(selectOptions(serviceTypes))}
          prioridades={toOpts(prios)}
          responsables={responsables.map((p) => ({ value: p.id, label: p.nombre }))}
          prioridadInicial={prios.find((p) => p.code === "media")?.code ?? prios[0]?.code ?? ""}
        />
      )}
    </div>
  );
}
