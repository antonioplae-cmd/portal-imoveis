import type { Metadata } from "next";
import Link from "next/link";
import { advertiserSummary, requireAdvertiser } from "@/lib/data/advertiser";
import { createClient } from "@/lib/supabase/server";
import { ChooseListingsForm } from "@/components/plans/ChooseListingsForm";

export const metadata: Metadata = { title: "Escolher anúncios no ar", robots: { index: false } };

export default async function ChooseListingsPage() {
  const adv = await requireAdvertiser();
  const supabase = await createClient();
  const [summary, { data: listings }] = await Promise.all([
    advertiserSummary(),
    supabase
      .from("listings")
      .select("id, title, status, paused_reason, published_at")
      .eq("advertiser_id", adv.user.id)
      .or("status.eq.active,and(status.eq.paused,paused_reason.eq.plan_limit)")
      .order("published_at", { ascending: false, nullsFirst: false }),
  ]);
  const limit = summary.plan?.max_active_listings ?? null;

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/painel/assinatura" className="text-sm text-brand-700 underline">Voltar para a assinatura</Link>
      <h1 className="text-2xl font-semibold">Quais anúncios ficam no ar?</h1>
      <p className="text-sm text-muted">
        {limit === null
          ? "Seu plano não tem limite de anúncios ativos."
          : `Seu plano (${summary.plan?.name}) permite até ${limit} ${limit === 1 ? "anúncio ativo" : "anúncios ativos"}. Os não marcados ficam pausados e podem voltar quando houver vaga.`}
      </p>
      <ChooseListingsForm
        limit={limit}
        listings={(listings ?? []).map((l) => ({ id: l.id, title: l.title ?? "Sem título", active: l.status === "active" }))}
      />
    </div>
  );
}
