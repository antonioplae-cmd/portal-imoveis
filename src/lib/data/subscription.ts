import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLive, type CurrentSubscription } from "@/lib/domain/plans";
import type { PlanAudience } from "@/config/plans";

export type PlanRow = {
  id: string;
  audience: PlanAudience;
  name: string;
  price_cents: number;
  max_active_listings: number | null;
  weekly_boosts: number;
  max_seats: number | null;
  max_cities: number | null;
  sort_order: number;
};

export type SubscriptionRow = {
  id: string;
  profile_id: string | null;
  agency_id: string | null;
  plan_id: string;
  audience: PlanAudience;
  status: CurrentSubscription["status"];
  provider: string;
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  billing_type: string | null;
  current_period_start: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  canceled_at: string | null;
  plan: PlanRow;
};

export type CheckoutRow = {
  id: string;
  plan_id: string;
  audience: PlanAudience;
  provider: string;
  status: "pending" | "paid" | "activated" | "canceled" | "failed";
  starts_at: string;
  invoice_url: string | null;
  created_at: string;
  plan: PlanRow;
};

export type PaymentRow = {
  id: string;
  amount_cents: number;
  status: string;
  billing_type: string | null;
  due_date: string | null;
  paid_at: string | null;
  invoice_url: string | null;
  created_at: string;
  plan_name: string;
};

const PLAN_COLUMNS = "id, audience, name, price_cents, max_active_listings, weekly_boosts, max_seats, max_cities, sort_order";

export async function activePlans(audience?: PlanAudience): Promise<PlanRow[]> {
  let q = createAdminClient().from("plans").select(PLAN_COLUMNS).eq("active", true).order("sort_order");
  if (audience) q = q.eq("audience", audience);
  const { data } = await q;
  return (data ?? []) as PlanRow[];
}

export async function planRow(id: string): Promise<PlanRow | null> {
  const { data } = await createAdminClient().from("plans").select(PLAN_COLUMNS).eq("id", id).eq("active", true).maybeSingle();
  return (data as PlanRow | null) ?? null;
}

export function toCurrent(s: SubscriptionRow): CurrentSubscription {
  return {
    planId: s.plan_id,
    priceCents: s.plan.price_cents,
    provider: s.provider,
    status: s.status,
    periodEnd: s.current_period_end ? new Date(s.current_period_end) : null,
    cancelAtPeriodEnd: s.cancel_at_period_end,
  };
}

function live(s: SubscriptionRow, now: Date) {
  return isLive(
    { status: s.status, provider: s.provider, currentPeriodEnd: s.current_period_end ? new Date(s.current_period_end) : null, cancelAtPeriodEnd: s.cancel_at_period_end },
    now,
  );
}

export type SubscriptionState = {
  /** Assinatura em vigor (a própria ou a da imobiliária) */
  current: SubscriptionRow | null;
  /** A assinatura em vigor é da imobiliária */
  viaAgency: boolean;
  /** Dono da imobiliária (gerencia a assinatura dela) */
  agencyOwner: { agencyId: string; name: string } | null;
  /** Checkout aguardando pagamento ou troca agendada */
  pending: CheckoutRow | null;
  scheduled: CheckoutRow | null;
  payments: PaymentRow[];
};

/** Situação da assinatura de um usuário num público (anunciante ou investidor) */
export async function subscriptionState(profileId: string, audiences: PlanAudience[]): Promise<SubscriptionState> {
  const db = createAdminClient();
  const now = new Date();
  const { data: broker } = await db.from("brokers").select("agency_id").eq("profile_id", profileId).maybeSingle();
  const agencyId = (broker?.agency_id as string | null) ?? null;

  const subsQuery = db
    .from("subscriptions")
    .select(`*, plan:plans(${PLAN_COLUMNS})`)
    .in("audience", audiences)
    .in("status", ["trialing", "active", "past_due"]);
  const [{ data: subs }, { data: agency }, { data: checkouts }] = await Promise.all([
    agencyId && audiences.includes("broker")
      ? subsQuery.or(`profile_id.eq.${profileId},agency_id.eq.${agencyId}`)
      : subsQuery.eq("profile_id", profileId),
    agencyId ? db.from("agencies").select("id, name, owner_profile_id").eq("id", agencyId).single() : Promise.resolve({ data: null }),
    db
      .from("checkouts")
      .select(`id, plan_id, audience, provider, status, starts_at, invoice_url, created_at, plan:plans(${PLAN_COLUMNS})`)
      .eq("profile_id", profileId)
      .in("audience", audiences)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const liveSubs = ((subs ?? []) as unknown as SubscriptionRow[]).filter((s) => live(s, now));
  // Mesmo critério do banco (advertiser_plan): vale o melhor plano entre o próprio e o da imobiliária
  const best = (list: SubscriptionRow[]) => [...list].sort((a, b) => b.plan.sort_order - a.plan.sort_order)[0];
  const own = best(liveSubs.filter((s) => s.profile_id === profileId));
  const ofAgency = best(liveSubs.filter((s) => !!s.agency_id && s.agency_id === agencyId));
  const current = best([own, ofAgency].filter(Boolean) as SubscriptionRow[]) ?? null;

  const cks = (checkouts ?? []) as unknown as CheckoutRow[];
  const pending = cks.find((c) => c.status === "pending" && new Date(c.starts_at) <= now) ?? null;
  const scheduled = cks.find((c) => (c.status === "pending" || c.status === "paid") && new Date(c.starts_at) > now) ?? null;

  // Histórico: pagamentos dos checkouts do usuário (inclui os da imobiliária que ele assinou)
  const ids = cks.map((c) => c.id);
  const planName = new Map(cks.map((c) => [c.id, c.plan.name]));
  const { data: pays } = ids.length
    ? await db
        .from("payments")
        .select("id, checkout_id, amount_cents, status, billing_type, due_date, paid_at, invoice_url, created_at")
        .in("checkout_id", ids)
        .order("due_date", { ascending: false })
        .limit(36)
    : { data: [] };

  return {
    current,
    viaAgency: !!current && current === ofAgency,
    agencyOwner: agency && agency.owner_profile_id === profileId ? { agencyId: agency.id, name: agency.name } : null,
    pending,
    scheduled,
    payments: (pays ?? []).map((p) => ({ ...p, plan_name: planName.get(p.checkout_id as string) ?? "" })) as PaymentRow[],
  };
}
