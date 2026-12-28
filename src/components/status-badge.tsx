import type { Tone } from "@/lib/status";

// Clases completas y estáticas: Tailwind solo genera las que ve escritas.
const TONE_CLASS: Record<Tone, string> = {
  ok: "bg-st-ok/10 text-st-ok",
  info: "bg-brand/10 text-brand-text",
  warn: "bg-st-warn/10 text-st-warn",
  bad: "bg-st-bad/10 text-st-bad",
  neutral: "bg-st-neutral/10 text-st-neutral",
};

export function StatusBadge({ label, tone }: { label: string; tone: Tone }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE_CLASS[tone]}`}
    >
      {label}
    </span>
  );
}
