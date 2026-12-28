import { getSessionProfile } from "@/lib/auth";
import { logout } from "@/app/login/actions";
import Link from "next/link";
import { LogOut, Settings, Users } from "lucide-react";
import { companyName } from "@/lib/config";
import { Sidebar } from "@/components/sidebar";
import { MobileNav } from "@/components/mobile-nav";

// Toda el área autenticada depende de la sesión: nunca se prerenderiza.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin } = await getSessionProfile();

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <Sidebar name={profile.nombre ?? profile.email} isAdmin={isAdmin} logoutAction={logout} />
      {/* Celular: barra superior con accesos complementarios + navegación inferior (MobileNav). */}
      <header className="flex items-center justify-between gap-2 bg-gt-ink px-4 py-3 text-white lg:hidden">
        <Link href="/" aria-label="Ir al inicio" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-full-dark.svg" alt={companyName} className="h-7 w-auto" />
        </Link>
        <div className="flex items-center gap-1">
          <Link
            href="/clientes"
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-white/85 hover:bg-white/10 hover:text-white"
          >
            <Users size={15} aria-hidden />
            Clientes
          </Link>
          {isAdmin && (
            <Link
              href="/configuracion"
              aria-label="Configuración y usuarios"
              className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-white/85 hover:bg-white/10 hover:text-white"
            >
              <Settings size={15} aria-hidden />
              Config
            </Link>
          )}
          <form action={logout}>
            <button type="submit" className="flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-medium text-white/80 hover:text-gt-yellow">
              <LogOut size={15} aria-hidden />
              Salir
            </button>
          </form>
        </div>
      </header>
      <main className="min-w-0 p-4 pb-28 sm:p-6 sm:pb-28 lg:p-10">{children}</main>
      <MobileNav />
    </div>
  );
}
