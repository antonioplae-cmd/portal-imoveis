import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatBRL } from "@/lib/format";
import { LeadsChart } from "@/components/admin/LeadsChart";
import { BarList } from "@/components/admin/BarList";

export const dynamic = "force-dynamic";

type Metrics = {
  mrr_cents: number;
  mrr_sample_cents: number;
  paying_subscriptions: number;
  active_listings: number;
  subscriptions_by_plan: { plan: string; audience: string; total: number; mrr_cents: number }[];
  brokers_by_plan: { plan: string; total: number }[];
  leads_by_day: { day: string; total: number; unique: number }[];
  active_listings_by_city: { city: string; total: number }[];
  queues: Record<"creci" | "listings" | "reports" | "duplicates" | "disputes" | "visitors" | "reviews", number>;
};

const QUEUES: { key: keyof Metrics["queues"]; label: string; href: string }[] = [
  { key: "creci", label: "CRECIs para conferir", href: "/admin/creci" },
  { key: "listings", label: "Anúncios para revisar", href: "/admin/anuncios" },
  { key: "reports", label: "Anúncios denunciados", href: "/admin/denuncias" },
  { key: "duplicates", label: "Suspeitas de duplicado", href: "/admin/duplicados" },
  { key: "disputes", label: "Leads contestados", href: "/admin/leads-contestados" },
  { key: "visitors", label: "Visitantes para conferir", href: "/admin/visitantes" },
  { key: "reviews", label: "Avaliações denunciadas", href: "/admin/avaliacoes" },
];

export default async function AdminHome() {
  const { data, error } = await createAdminClient().rpc("admin_metrics", { p_days: 30 });
  if (error) throw error;
  const m = data as Metrics;
  const leads30 = m.leads_by_day.reduce((s, d) => s + d.total, 0);

  return (
    <div>
      <h1 className="text-2xl font-semibold">Administração</h1>

      <h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Filas</h2>
      <div className="mt-2 grid gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="admin-queues">
        {QUEUES.map((q) => (
          <Link key={q.key} href={q.href} className={`rounded-xl border p-4 hover:border-brand-300 ${m.queues[q.key] > 0 ? "border-brand-300 bg-brand-50/40" : "border-line"}`}>
            <p className="text-sm text-muted">{q.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{m.queues[q.key]}</p>
          </Link>
        ))}
      </div>

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-muted">Negócio</h2>
      <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="admin-kpis">
        <Stat label="Receita mensal recorrente" value={formatBRL(m.mrr_cents)} hint={m.mrr_sample_cents > 0 ? `${formatBRL(m.mrr_sample_cents)} são assinaturas de exemplo` : "Assinaturas pagas em vigor"} />
        <Stat label="Assinaturas pagas" value={String(m.paying_subscriptions)} />
        <Stat label="Imóveis no ar" value={String(m.active_listings)} />
        <Stat label="Contatos em 30 dias" value={String(leads30)} hint="Telefone confirmado por código" />
      </div>

      <div className="mt-4">
        <LeadsChart days={m.leads_by_day} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <BarList title="Corretores aprovados por plano" rows={m.brokers_by_plan.map((r) => ({ label: r.plan, value: r.total }))} testId="brokers-by-plan" />
        <BarList title="Receita por plano" rows={m.subscriptions_by_plan.filter((r) => r.mrr_cents > 0).map((r) => ({ label: r.plan, value: r.mrr_cents }))} format={formatBRL} />
        <BarList title="Imóveis no ar por cidade" rows={m.active_listings_by_city.map((r) => ({ label: r.city, value: r.total }))} />
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
