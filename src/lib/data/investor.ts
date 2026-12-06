import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { ListingCard } from "@/lib/domain/types";
import type { PropertyType } from "@/lib/domain/types";
import { RULES } from "@/config/rules";

export type InvestorPlan = {
  id: "radar" | "investidor" | "profissional";
  name: string;
  max_cities: number | null;
  alert_frequency: "daily" | "immediate";
};

/** Plano de investidor vigente do usuário logado (null se não tiver) */
export const getInvestorPlan = cache(async (): Promise<InvestorPlan | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_investor_plan");
  if (error) throw error;
  const plan = data as InvestorPlan | null;
  return plan?.id ? plan : null;
});

export const hasAiAnalysis = (plan: InvestorPlan | null) => plan?.id === "investidor" || plan?.id === "profissional";
export const hasExport = (plan: InvestorPlan | null) => plan?.id === "profissional";

export type { OpportunityFilters } from "@/lib/investor/params";
import type { OpportunityFilters } from "@/lib/investor/params";

export type Opportunity = ListingCard & { discount_pct: number };

export async function opportunities(f: OpportunityFilters, limit = 24): Promise<{ items: Opportunity[]; total: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("investor_opportunities", {
    p_city: f.city,
    p_purpose: f.purpose,
    p_types: f.types.length ? f.types : null,
    p_min_discount: f.minDiscount,
    p_below_ratio: RULES.priceBadge.belowRatio,
    p_min_comparables: RULES.priceBadge.minComparables,
    p_limit: limit,
    p_offset: (f.page - 1) * limit,
  });
  if (error) throw error;
  const items = (data ?? []) as Opportunity[];
  return { items, total: items[0]?.total_count ?? 0 };
}

export type PriceEval = {
  comparables: number;
  median_price_per_m2: number | null;
  p25_price_per_m2: number | null;
  p75_price_per_m2: number | null;
  ratio: number | null;
  computed_at: string;
};

export async function priceEval(listingId: string): Promise<PriceEval | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("listing_price_evals")
    .select("comparables, median_price_per_m2, p25_price_per_m2, p75_price_per_m2, ratio, computed_at")
    .eq("listing_id", listingId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    comparables: data.comparables,
    median_price_per_m2: num(data.median_price_per_m2),
    p25_price_per_m2: num(data.p25_price_per_m2),
    p75_price_per_m2: num(data.p75_price_per_m2),
    ratio: num(data.ratio),
    computed_at: data.computed_at,
  };
}

export async function comparables(listingId: string, limit = 12): Promise<ListingCard[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listing_comparables", { p_listing: listingId, p_limit: limit });
  if (error) throw error;
  return (data ?? []) as ListingCard[];
}

export type InvestorAlert = {
  id: string;
  city_id: string;
  property_types: PropertyType[];
  purpose: "sale" | "rent";
  min_price_cents: number | null;
  max_price_cents: number | null;
  min_discount_pct: number;
  active: boolean;
  created_at: string;
};

export async function myAlerts(): Promise<InvestorAlert[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("investor_alerts")
    .select("id, city_id, property_types, purpose, min_price_cents, max_price_cents, min_discount_pct, active, created_at")
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((a) => ({ ...a, min_discount_pct: Number(a.min_discount_pct) })) as InvestorAlert[];
}
