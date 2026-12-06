/** Lista com barras horizontais (série única): nome, barra proporcional e valor em texto */
export function BarList({ title, rows, format = (n) => String(n), testId }: { title: string; rows: { label: string; value: number }[]; format?: (n: number) => string; testId?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <figure className="rounded-xl border border-line bg-white p-4" data-testid={testId}>
      <figcaption className="text-sm font-semibold">{title}</figcaption>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Sem dados ainda.</p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {rows.map((r) => (
            <li key={r.label} className="grid grid-cols-[8rem_1fr_auto] items-center gap-3">
              <span className="truncate">{r.label}</span>
              <span className="h-2.5 rounded-r bg-surface">
                <span className="block h-full rounded-r bg-brand-600" style={{ width: `${(r.value / max) * 100}%` }} />
              </span>
              <span className="tabular-nums">{format(r.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
