import { EmptyState } from "./empty-state";

export type Column<T> = {
  header: string;
  cell: (row: T) => React.ReactNode;
  /** Alinea a la derecha (montos). */
  numeric?: boolean;
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyTitle = "Sin resultados",
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyTitle?: string;
}) {
  if (rows.length === 0) return <EmptyState title={emptyTitle} />;

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            {columns.map((c) => (
              <th key={c.header} scope="col" className={`px-3 py-2.5 font-medium ${c.numeric ? "text-right" : ""}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-border last:border-0 hover:bg-gt-surface/60">
              {columns.map((c) => (
                <td key={c.header} className={`px-3 py-2.5 align-top ${c.numeric ? "text-right tabular-nums" : ""}`}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
