import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { ClienteForm } from "./cliente-form";

export const metadata = { title: "Nuevo cliente" };

export default async function NuevoClientePage() {
  const { canWrite } = await getSessionProfile();
  if (!canWrite) notFound();

  return (
    <div className="space-y-6">
      <header>
        <Link href="/clientes" className="text-sm text-brand-text hover:underline">
          ← Clientes
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">Nuevo cliente</h1>
      </header>
      <ClienteForm />
    </div>
  );
}
