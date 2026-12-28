"use client";

import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type EstadoBar = { label: string; cantidad: number; color: string };

/** Barras horizontales: proyectos por Estado General. Los colores son variables CSS del tema (claro/oscuro). */
export function EstadoChart({ data }: { data: EstadoBar[] }) {
  return (
    <div role="img" aria-label="Proyectos por estado general" style={{ height: Math.max(160, data.length * 40) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
          <XAxis type="number" allowDecimals={false} hide />
          <YAxis
            type="category"
            dataKey="label"
            width={170}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--foreground)", fontSize: 12 }}
          />
          <Tooltip
            cursor={{ fill: "var(--border)", opacity: 0.4 }}
            contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8 }}
            formatter={(v) => [String(v), "Proyectos"]}
          />
          <Bar dataKey="cantidad" barSize={24} radius={[0, 4, 4, 0]} label={{ position: "right", fill: "var(--foreground)", fontSize: 12 }}>
            {data.map((d) => (
              <Cell key={d.label} fill={d.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
