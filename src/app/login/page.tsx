import { safeNextPath } from "@/lib/safe-redirect";
import { companyName } from "@/lib/config";
import { LoginForm } from "./login-form";
import { RecoveryRedirect } from "./recovery-redirect";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <RecoveryRedirect />
      <section className="hidden flex-col justify-between bg-gt-ink p-12 lg:flex">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-full-dark.svg" alt={companyName} className="w-72" />
        <div>
          <p className="text-2xl font-semibold leading-snug text-white">
            Seguimiento de proyectos, documentos e informes en un solo lugar.
          </p>
          <div className="mt-6 h-1 w-16 rounded bg-gt-yellow" />
        </div>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-full.svg" alt={companyName} className="mb-8 w-48 lg:hidden" />
          <h1 className="text-2xl font-semibold">Ingresar al ERP</h1>
          <p className="mb-8 mt-1 text-sm text-muted">Acceso solo para usuarios autorizados.</p>
          {error === "inactivo" && (
            <p role="alert" className="mb-5 text-sm font-medium text-st-bad">
              Tu usuario está desactivado. Contacta al administrador.
            </p>
          )}
          <LoginForm next={safeNextPath(next)} />
        </div>
      </section>
    </main>
  );
}
