"use client";

import { useId, useState } from "react";

type Point = { day: string; value: number };

/** Cor validada (croma e contraste) para barras sobre fundo branco */
const BAR = "#3a775c";
const BAR_ACTIVE = "#213f32";

const W = 640;
const H = 200;
const PAD = { top: 12, right: 8, bottom: 26, left: 36 };

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s * 4 >= v) ?? pow * 10;
  return step * 4;
}

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const longDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" });

/**
 * Barras diárias de uma série só (o título nomeia a série; sem legenda).
 * Passe o mouse, toque ou use as setas do teclado para ver o valor de cada dia;
 * a tabela abaixo traz todos os valores sem depender do hover.
 */
export function DailyBarChart({ title, unit, data }: { title: string; unit: [string, string]; data: Point[] }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / Math.max(data.length, 1);
  const barW = Math.max(2, slot - 2); // 2px de respiro entre barras
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const ticks = [0, max / 2, max];
  const labelEvery = Math.ceil(data.length / 6);
  const total = data.reduce((s, d) => s + d.value, 0);
  const a = active !== null ? data[active] : null;
  const fmt = (v: number) => `${v.toLocaleString("pt-BR")} ${v === 1 ? unit[0] : unit[1]}`;

  return (
    <figure className="rounded-xl border border-line p-4">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted">Total no período: <strong className="text-ink">{total.toLocaleString("pt-BR")}</strong></span>
      </figcaption>
      <div className="relative mt-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
          role="img"
          aria-label={`${title}: gráfico de barras por dia. Use as setas para percorrer os dias.`}
          aria-describedby={`${id}-live`}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setActive((i) => Math.min(data.length - 1, (i ?? -1) + 1));
            if (e.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? data.length) - 1));
            if (e.key === "Escape") setActive(null);
          }}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e7e0d5" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#6b645a">{t.toLocaleString("pt-BR")}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = PAD.left + i * slot + 1;
            const h = Math.max(0, PAD.top + innerH - y(d.value));
            const r = Math.min(4, barW / 2, h);
            return (
              <g key={d.day} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
                {/* área de toque maior que a barra */}
                <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={innerH} fill="transparent" />
                {h > 0 && (
                  <path
                    d={`M${x},${PAD.top + innerH} v${-(h - r)} q0,${-r} ${r},${-r} h${barW - 2 * r} q${r},0 ${r},${r} v${h - r} z`}
                    fill={active === i ? BAR_ACTIVE : BAR}
                  />
                )}
                {i % labelEvery === 0 && (
                  <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="#6b645a">{dayLabel(d.day)}</text>
                )}
              </g>
            );
          })}
          <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top + innerH} y2={PAD.top + innerH} stroke="#d9d0c2" strokeWidth={1} />
        </svg>
        {a && active !== null && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-line bg-white px-3 py-1.5 text-sm shadow-md"
            style={{ left: `${((PAD.left + active * slot + slot / 2) / W) * 100}%` }}
          >
            <strong className="block">{fmt(a.value)}</strong>
            <span className="text-xs text-muted">{longDay(a.day)}</span>
          </div>
        )}
        <p id={`${id}-live`} className="sr-only" aria-live="polite">{a ? `${longDay(a.day)}: ${fmt(a.value)}` : ""}</p>
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-brand-700">Ver como tabela</summary>
        <table className="mt-2 w-full text-left">
          <thead><tr className="text-muted"><th className="py-1 font-medium">Dia</th><th className="py-1 text-right font-medium">{unit[1]}</th></tr></thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.day} className="border-t border-line"><td className="py-1">{longDay(d.day)}</td><td className="py-1 text-right tabular-nums">{d.value.toLocaleString("pt-BR")}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
