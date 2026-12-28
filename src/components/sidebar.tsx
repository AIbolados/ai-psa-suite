import Link from "next/link";
import { companyName } from "@/lib/config";
import { FolderKanban, LayoutDashboard, LogOut, Mic, Settings, ShoppingBag, Target, Users } from "lucide-react";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/bitacora", label: "Bitácora", icon: Mic },
  { href: "/leads", label: "Leads", icon: Target },
  { href: "/tienda", label: "Tienda", icon: ShoppingBag },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/proyectos", label: "Proyectos", icon: FolderKanban },
];
const NAV_ADMIN = [{ href: "/configuracion", label: "Configuración", icon: Settings }];

export function Sidebar({
  name,
  isAdmin,
  logoutAction,
}: {
  name: string;
  isAdmin: boolean;
  logoutAction: () => Promise<void>;
}) {
  return (
    <aside className="hidden flex-col bg-gt-ink p-5 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh">
      <Link href="/" aria-label="Ir al dashboard">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-full-dark.svg" alt={companyName} className="w-40" />
      </Link>

      <nav className="mt-8 flex flex-col gap-1" aria-label="Principal">
        {[...NAV, ...(isAdmin ? NAV_ADMIN : [])].map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <Icon size={18} aria-hidden />
            {label}
          </Link>
        ))}
      </nav>

      <div className="mt-auto border-t border-white/10 pt-4">
        <p className="truncate text-xs text-white/60" title={name}>
          {name}
        </p>
        <form action={logoutAction}>
          <button
            type="submit"
            className="mt-2 flex items-center gap-2 text-sm text-white/80 hover:text-gt-yellow"
          >
            <LogOut size={16} aria-hidden />
            Cerrar sesión
          </button>
        </form>
      </div>
    </aside>
  );
}
