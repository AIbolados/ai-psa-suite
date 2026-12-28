import { companyName } from "@/lib/config";
import { ClaveForm } from "./clave-form";

export default function EstablecerClavePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-full.svg" alt={companyName} className="mb-8 w-48" />
        <h1 className="text-2xl font-semibold">Crea tu contraseña</h1>
        <p className="mb-8 mt-1 text-sm text-muted">Correo confirmado. Elige la contraseña con la que ingresarás al ERP.</p>
        <ClaveForm />
      </div>
    </main>
  );
}
