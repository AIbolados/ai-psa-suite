import Link from "next/link";

export type TabItem = { key: string; label: string };

/** Pestañas por enlace (`?tab=`): funcionan en el servidor, sin estado de cliente. */
export function Tabs({ basePath, items, active }: { basePath: string; items: TabItem[]; active: string }) {
  return (
    <nav aria-label="Secciones" className="flex gap-1 overflow-x-auto border-b border-border">
      {items.map((t) => (
        <Link
          key={t.key}
          href={`${basePath}?tab=${t.key}`}
          aria-current={t.key === active ? "page" : undefined}
          className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition ${
            t.key === active ? "border-brand text-brand-text" : "border-transparent text-muted hover:text-foreground"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
