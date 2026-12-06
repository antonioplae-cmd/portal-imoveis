"use client";

import { useState } from "react";

type Day = { day: string; total: number; unique: number };

const W = 720;
const H = 220;
const PAD = { top: 12, right: 8, bottom: 28, left: 36 };

function niceMax(v: number): number {
  if (v <= 5) return 5;
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / step) * step;
}

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });

/**
 * Contatos por dia (série única: sem legenda, o título nomeia).
 * Barras finas com ponta arredondada, grade discreta, dica ao passar o mouse
 * numa área maior que a barra, e a tabela com os mesmos números.
 */
export function LeadsChart({ days }: { days: Day[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...days.map((d) => d.total)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / days.length;
  const bar = Math.max(2, slot - 2); // 2px de folga entre barras
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const h = hover !== null ? days[hover] : null;

  return (
    <figure className="rounded-xl border border-line bg-white p-4">
      <figcaption className="text-sm font-semibold">Contatos por dia, últimos {days.length} dias</figcaption>
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Contatos por dia. Total no período: ${days.reduce((s, d) => s + d.total, 0)}.`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--color-muted)">{Math.round(t)}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const x = PAD.left + i * slot + 1;
            const top = y(d.total);
            const height = PAD.top + plotH - top;
            const r = Math.min(4, bar / 2, height);
            return (
              <g key={d.day}>
                {height > 0 && (
                  // Ponta arredondada só em cima; base reta na linha do zero
                  <path
                    d={`M${x},${PAD.top + plotH} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${PAD.top + plotH} Z`}
                    fill={hover === i ? "var(--color-brand-900)" : "var(--color-brand-600)"}
                  />
                )}
                {i % 7 === days.length % 7 && (
                  <text x={x + bar / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--color-muted)">{dayLabel(d.day)}</text>
                )}
                <rect
                  x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent"
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}
                  aria-label={`${dayLabel(d.day)}: ${d.total} contatos`}
                />
              </g>
            );
          })}
        </svg>
        {h && hover !== null && (
          <div
            role="tooltip"
            className="pointer-events-none absolute top-0 rounded-lg border border-line bg-white px-3 py-2 text-xs shadow"
            style={{ left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%`, transform: `translateX(${hover > days.length / 2 ? "-100%" : "0"})` }}
          >
            <p className="font-semibold">{dayLabel(h.day)}</p>
            <p>{h.total} contatos · {h.unique} sem repetição</p>
          </div>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted underline">Ver tabela</summary>
        <table className="mt-2 w-full text-left text-xs">
          <thead><tr className="text-muted"><th className="py-1">Dia</th><th>Contatos</th><th>Sem repetição</th></tr></thead>
          <tbody>
            {days.map((d) => <tr key={d.day} className="border-t border-line"><td className="py-1">{dayLabel(d.day)}</td><td>{d.total}</td><td>{d.unique}</td></tr>)}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
