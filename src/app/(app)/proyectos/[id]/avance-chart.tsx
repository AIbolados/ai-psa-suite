"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type EtapaBar = { nombre: string; avance: number; items: number };

const corto = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);

/** Barras verticales: avance (0–100 %) de cada etapa del proyecto. Colores = variables CSS del tema. */
export function AvanceChart({ data }: { data: EtapaBar[] }) {
  return (
    <div role="img" aria-label="Avance por etapa del proyecto" style={{ height: 280 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: 0, right: 8, top: 20, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="nombre" tickLine={false} axisLine={false} interval={0} tickFormatter={corto} tick={{ fill: "var(--foreground)", fontSize: 12 }} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" width={44} tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} />
          <Tooltip
            cursor={{ fill: "var(--border)", opacity: 0.4 }}
            contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8 }}
            formatter={(v, _n, item) => [`${v}%`, `${(item.payload as EtapaBar).items} ítems`]}
            labelFormatter={(l) => String(l)}
          />
          <Bar dataKey="avance" fill="var(--brand)" maxBarSize={56} radius={[4, 4, 0, 0]} label={{ position: "top", fill: "var(--foreground)", fontSize: 12, formatter: (v: unknown) => `${v}%` }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
