import type { Metadata } from "next";
import Link from "next/link";
import { advertiserSummary, publishBlocker, requireAdvertiser } from "@/lib/data/advertiser";
import { createClient } from "@/lib/supabase/server";
import { CreciStatus } from "@/components/advertiser/CreciStatus";
import { primaryButton } from "@/components/forms/ui";

export const metadata: Metadata = { title: "Painel", robots: { index: false } };

type Stats = { listings: { views: number; leads: number; contact_clicks: number }[] };

export default async function PanelHome({ searchParams }: PageProps<"/painel">) {
  const adv = await requireAdvertiser();
  const { cadastro } = await searchParams;
  const supabase = await createClient();
  const [summary, { data: stats }, { count: newLeads }, { count: drafts }] = await Promise.all([
    advertiserSummary(),
    supabase.rpc("my_listing_stats", { p_days: 30 }),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("advertiser_id", adv.user.id).eq("status", "new"),
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("advertiser_id", adv.user.id).eq("status", "draft"),
  ]);
  const totals = ((stats as Stats | null)?.listings ?? []).reduce(
    (acc, l) => ({ views: acc.views + l.views, leads: acc.leads + l.leads }),
    { views: 0, leads: 0 },
  );
  const blocker = publishBlocker(adv);
  const plan = summary.plan;

  return (
    <div className="space-y-6">
      {cadastro === "enviado" && <p role="status" className="rounded-lg bg-brand-50 px-4 py-3 text-brand-900">Cadastro enviado. Avisaremos por e-mail quando o CRECI for verificado.</p>}
      {cadastro === "proprietario" && <p role="status" className="rounded-lg bg-brand-50 px-4 py-3 text-brand-900">Cadastro concluído. Agora é só cadastrar o seu imóvel.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Olá, {adv.displayName.split(" ")[0]}</h1>
        <Link href="/painel/imoveis/novo" className={primaryButton}>Cadastrar imóvel</Link>
      </div>
      {adv.broker && adv.broker.creci_status !== "approved" && <CreciStatus broker={adv.broker} />}
      {blocker && adv.kind === "owner" && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{blocker}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Anúncios ativos" value={plan?.max_active_listings ? `${summary.active_listings} de ${plan.max_active_listings}` : String(summary.active_listings)} href="/painel/imoveis" />
        <Tile label="Visualizações (30 dias)" value={totals.views.toLocaleString("pt-BR")} href="/painel/estatisticas" />
        <Tile label="Contatos (30 dias)" value={totals.leads.toLocaleString("pt-BR")} hint={newLeads ? `${newLeads} sem resposta` : undefined} href="/painel/leads" />
        <Tile
          label="Destaques desta semana"
          value={plan && plan.weekly_boosts > 0 ? `${summary.boosts_used} de ${plan.weekly_boosts}` : "Sem destaques"}
          hint={summary.boosts_shared_with_agency ? "Cota compartilhada com a imobiliária" : undefined}
          href="/painel/imoveis"
        />
      </div>

      <section className="rounded-xl border border-line p-5">
        <h2 className="font-semibold">Seu plano</h2>
        {plan ? (
          <p className="mt-1 text-sm text-muted">
            <strong className="text-ink">{plan.name}</strong>:{" "}
            {plan.max_active_listings ? `até ${plan.max_active_listings} anúncios ativos` : "anúncios ilimitados"}
            {plan.weekly_boosts > 0 ? `, ${plan.weekly_boosts} destaques por semana` : ""}. Você não paga por contato recebido.
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">
            {adv.kind === "broker" ? "O plano Grátis é liberado assim que o CRECI for aprovado." : "Você ainda não tem um plano ativo."}
          </p>
        )}
        <Link href="/painel/assinatura" className="mt-3 inline-block text-sm font-semibold text-brand-700 underline">
          {plan && plan.id !== "gratis" ? "Ver assinatura" : "Ver planos"}
        </Link>
      </section>

      {!!drafts && (
        <p className="text-sm">
          Você tem {drafts} {drafts === 1 ? "rascunho" : "rascunhos"}. <Link href="/painel/imoveis?status=draft" className="font-semibold text-brand-700 underline">Continuar</Link>
        </p>
      )}
    </div>
  );
}

function Tile({ label, value, hint, href }: { label: string; value: string; hint?: string; href: string }) {
  return (
    <Link href={href} className="rounded-xl border border-line p-4 hover:border-brand-300">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {hint && <p className="text-xs text-accent-700">{hint}</p>}
    </Link>
  );
}
