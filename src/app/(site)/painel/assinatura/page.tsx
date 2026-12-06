import type { Metadata } from "next";
import { requireAdvertiser } from "@/lib/data/advertiser";
import { activePlans, subscriptionState } from "@/lib/data/subscription";
import { createAdminClient } from "@/lib/supabase/admin";
import { SubscriptionOverview } from "@/components/plans/SubscriptionOverview";
import { planById } from "@/config/plans";

export const metadata: Metadata = { title: "Assinatura", robots: { index: false } };

export default async function SubscriptionPage({ searchParams }: PageProps<"/painel/assinatura">) {
  const adv = await requireAdvertiser();
  const { checkout } = await searchParams;
  const db = createAdminClient();
  const [state, plans, { count: active }, { count: limitPaused }] = await Promise.all([
    subscriptionState(adv.user.id, ["broker", "owner"]),
    activePlans(adv.kind === "owner" ? "owner" : "broker"),
    db.from("listings").select("id", { count: "exact", head: true }).eq("advertiser_id", adv.user.id).in("status", ["active", "pending_review"]),
    db.from("listings").select("id", { count: "exact", head: true }).eq("advertiser_id", adv.user.id).eq("status", "paused").eq("paused_reason", "plan_limit"),
  ]);

  const approvedBroker = adv.kind === "broker" && adv.broker?.creci_status === "approved";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Assinatura</h1>
        <p className="mt-1 text-sm text-muted">Você nunca paga por contato recebido. Troque ou cancele o plano quando quiser.</p>
      </div>
      {adv.kind === "broker" && !approvedBroker && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Os planos ficam disponíveis depois que o seu CRECI for verificado. Os 100 primeiros corretores verificados ganham o plano Destaque por 3 meses.
        </p>
      )}
      <SubscriptionOverview
        state={state}
        plans={approvedBroker || adv.kind === "owner" ? plans : []}
        flash={typeof checkout === "string" ? checkout : undefined}
        usage={{
          active: active ?? 0,
          limitPaused: limitPaused ?? 0,
          freeLimit: adv.kind === "owner" ? 0 : approvedBroker ? planById("gratis")!.maxActiveListings : 0,
        }}
        fallbackLabel={adv.kind === "owner" ? "sem plano (o anúncio sai do ar)" : approvedBroker ? "Grátis" : "sem plano"}
      />
    </div>
  );
}
