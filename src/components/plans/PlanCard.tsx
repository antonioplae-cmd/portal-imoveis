import Link from "next/link";
import type { ReactNode } from "react";
import { formatPlanPrice } from "@/lib/domain/plans";
import { planById } from "@/config/plans";

export function PlanCard({
  planId,
  name,
  priceCents,
  highlight,
  badge,
  action,
}: {
  planId: string;
  name: string;
  priceCents: number;
  highlight?: boolean;
  badge?: string;
  action?: ReactNode;
}) {
  const config = planById(planId);
  return (
    <div className={`flex flex-col rounded-xl border p-5 ${highlight ? "border-brand-500 ring-2 ring-brand-200" : "border-line"}`} data-plan={planId}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-semibold">{name}</h3>
        {badge && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-900">{badge}</span>}
      </div>
      <p className="mt-2">
        <span className="text-2xl font-bold">{priceCents === 0 ? "R$ 0" : formatPlanPrice(priceCents)}</span>
        {priceCents > 0 && <span className="text-sm text-muted"> /mês</span>}
      </p>
      <ul className="mt-4 flex-1 space-y-2 text-sm">
        {(config?.highlights ?? []).map((h) => (
          <li key={h} className="flex gap-2"><span aria-hidden className="text-brand-700">✓</span>{h}</li>
        ))}
      </ul>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PlanLink({ href, children, primary }: { href: string; children: ReactNode; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={`inline-flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold ${primary ? "bg-brand-900 text-white hover:bg-brand-800" : "border border-line bg-white hover:bg-surface"}`}
    >
      {children}
    </Link>
  );
}
