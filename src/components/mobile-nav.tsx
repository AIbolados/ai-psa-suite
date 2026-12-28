"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderKanban, LayoutDashboard, Mic, ShoppingBag, Target } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Inicio", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Target },
  { href: "/bitacora", label: "Bitácora", icon: Mic, destacado: true },
  { href: "/proyectos", label: "Proyectos", icon: FolderKanban },
  { href: "/tienda", label: "Tienda", icon: ShoppingBag },
];

const activo = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

/** Barra inferior para celular: botones grandes al alcance del pulgar y la bitácora al centro. */
export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-gt-ink pb-[env(safe-area-inset-bottom)] text-white lg:hidden"
    >
      <ul className="grid grid-cols-5">
        {ITEMS.map(({ href, label, icon: Icon, destacado }) => {
          const on = activo(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition ${on ? "text-gt-yellow" : "text-white/75"}`}
              >
                {destacado ? (
                  <span className={`-mt-6 flex size-14 items-center justify-center rounded-full shadow-lg ring-4 ring-gt-ink ${on ? "bg-gt-yellow text-gt-ink" : "bg-brand text-white"}`}>
                    <Icon size={26} aria-hidden />
                  </span>
                ) : (
                  <Icon size={22} aria-hidden />
                )}
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
