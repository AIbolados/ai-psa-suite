import { getSessionProfile } from "@/lib/auth";
import { getCatalogs } from "@/lib/catalogs";
import { EmptyState } from "@/components/empty-state";
import { CrearUsuarioForm, ListaUsuarios, ParametrosForm } from "./config-forms";

export const metadata = { title: "Configuración" };

export default async function ConfiguracionPage() {
  const { supabase, profile, isAdmin } = await getSessionProfile();

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-3xl">
        <EmptyState title="Acceso restringido">
          Solo un usuario con rol Administrador puede gestionar usuarios y parámetros del ERP.
        </EmptyState>
      </div>
    );
  }

  const [{ data: usuarios, error }, { settings }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, nombre, role, activo, created_at")
      .order("created_at", { ascending: true }),
    getCatalogs(),
  ]);

  if (error) {
    throw new Error("No se pudieron cargar los usuarios del sistema.");
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Configuración y usuarios</h1>
        <p className="mt-1 text-sm text-muted">
          Administra los accesos al ERP, crea cuentas con permisos totales o por rol y ajusta los parámetros operativos.
        </p>
      </header>

      <CrearUsuarioForm />

      <ListaUsuarios usuarios={usuarios ?? []} myId={profile.id} />

      <ParametrosForm initial={settings} />
    </div>
  );
}
