import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md rounded-xl border border-border bg-card p-8 text-center">
      <h1 className="text-lg font-semibold">No encontrado</h1>
      <p className="mt-2 text-sm text-muted">El registro no existe o no tienes acceso.</p>
      <Link href="/" className="mt-5 inline-block text-sm font-medium text-brand-text hover:underline">
        Volver al dashboard
      </Link>
    </div>
  );
}
