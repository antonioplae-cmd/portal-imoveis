"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { getInvestorPlan, hasAiAnalysis, priceEval } from "@/lib/data/investor";
import { getListing } from "@/lib/data/listings";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { analyzePrice, type PriceAnalysis } from "@/lib/ai/price-analysis";
import { parseBRLToCents } from "@/lib/domain/listing";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { PROPERTY_TYPES } from "@/lib/search/intent";
import { AI_RULES } from "@/config/rules";

// ---------------------------------------------------------------------
// Análise por IA
// ---------------------------------------------------------------------
export type AnalysisState = { analysis?: PriceAnalysis; error?: string };

const CACHE_HOURS = 24;

export async function generateAnalysis(_prev: AnalysisState, formData: FormData): Promise<AnalysisState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre na sua conta." };
  const plan = await getInvestorPlan();
  if (!hasAiAnalysis(plan)) return { error: "A análise por IA faz parte dos planos Investidor e Profissional." };

  const id = z.uuid().safeParse(formData.get("listing_id"));
  if (!id.success) return { error: "Imóvel inválido." };
  const [listing, ev] = await Promise.all([getListing(id.data), priceEval(id.data)]);
  if (!listing || listing.status !== "active") return { error: "Este imóvel não está mais no ar." };
  if (!ev || ev.ratio == null || ev.median_price_per_m2 == null) return { error: "Ainda não há comparáveis para analisar este imóvel." };

  // Cache por imóvel: a mesma análise serve a todos os investidores enquanto os números não mudam
  const db = createAdminClient();
  const { data: cached } = await db.from("listing_ai_analyses").select("content, ratio, created_at").eq("listing_id", id.data).maybeSingle();
  if (cached && Number(cached.ratio) === ev.ratio && Date.now() - new Date(cached.created_at).getTime() < CACHE_HOURS * 3600_000) {
    return { analysis: JSON.parse(cached.content) as PriceAnalysis };
  }

  const day = new Date().toISOString().slice(0, 10);
  if (!(await withinRateLimit(`analise:${user.id}:${day}`, 86400, AI_RULES.maxAnalysesPerDay))) {
    return { error: `Você chegou ao limite de ${AI_RULES.maxAnalysesPerDay} análises por dia. Tente amanhã.` };
  }

  const analysis = await analyzePrice({
    typeLabel: PROPERTY_TYPE_LABEL[listing.property_type],
    purpose: listing.purpose,
    neighborhood: listing.neighborhood_name,
    city: listing.city_name,
    areaM2: Number(listing.area_m2),
    bedrooms: listing.bedrooms,
    priceCents: listing.price_cents,
    pricePerM2: Number(listing.price_per_m2),
    medianPerM2: ev.median_price_per_m2,
    p25PerM2: ev.p25_price_per_m2,
    p75PerM2: ev.p75_price_per_m2,
    comparables: ev.comparables,
    diffPct: Math.round((ev.ratio - 1) * 1000) / 10,
    condoFeeCents: listing.condo_fee_cents,
    amenities: listing.amenities,
    daysListed: listing.published_at ? Math.floor((Date.now() - new Date(listing.published_at).getTime()) / 86400_000) : null,
  });
  await db.from("listing_ai_analyses").upsert({
    listing_id: id.data,
    content: JSON.stringify(analysis),
    ratio: ev.ratio,
    source: analysis.source,
    created_at: new Date().toISOString(),
  });
  return { analysis };
}

// ---------------------------------------------------------------------
// Alertas do investidor
// ---------------------------------------------------------------------
export type AlertState = { error?: string; message?: string };

const ALERT_ERRORS: Record<string, string> = {
  ALERT_NO_PLAN: "Assine um plano de investidor para criar alertas.",
  ALERT_CITY_LIMIT: "Seu plano não permite alertas em mais cidades. Desative um alerta de outra cidade ou mude de plano.",
  ALERT_DISCOUNT_RANGE: "O desconto mínimo precisa ficar entre 5% e 60%.",
  ALERT_PRICE_RANGE: "O preço mínimo não pode ser maior que o máximo.",
  ALERT_TOO_MANY: "Você chegou ao limite de 20 alertas.",
};

function alertError(error: { message?: string } | null): string {
  const key = Object.keys(ALERT_ERRORS).find((k) => error?.message?.includes(k));
  if (!key) console.error(error);
  return key ? ALERT_ERRORS[key] : "Não foi possível salvar o alerta. Tente de novo.";
}

export async function createAlert(_prev: AlertState, formData: FormData): Promise<AlertState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre na sua conta." };
  const cityId = z.uuid().safeParse(formData.get("city_id"));
  if (!cityId.success) return { error: "Escolha a cidade." };
  const discount = Number(formData.get("min_discount_pct"));
  const types = formData.getAll("tipo").map(String).filter((t) => PROPERTY_TYPES.includes(t as never));
  const minPrice = parseBRLToCents(String(formData.get("min_price") ?? ""));
  const maxPrice = parseBRLToCents(String(formData.get("max_price") ?? ""));

  const supabase = await createClient();
  const { error } = await supabase.from("investor_alerts").insert({
    profile_id: user.id,
    city_id: cityId.data,
    purpose: formData.get("purpose") === "rent" ? "rent" : "sale",
    property_types: types,
    min_price_cents: minPrice,
    max_price_cents: maxPrice,
    min_discount_pct: Number.isFinite(discount) ? discount : 15,
  });
  if (error) return { error: alertError(error) };
  revalidatePath("/investidor/alertas");
  return { message: "Alerta criado. Você recebe por e-mail os imóveis novos que entrarem nesse critério." };
}

export async function toggleAlert(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("investor_alerts").update({ active: formData.get("active") === "1" }).eq("id", id);
  if (error) {
    const key = Object.keys(ALERT_ERRORS).find((k) => error.message?.includes(k)) ?? "ERRO";
    redirect(`/investidor/alertas?erro=${key}`);
  }
  revalidatePath("/investidor/alertas");
}

export async function deleteAlert(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  await supabase.from("investor_alerts").delete().eq("id", id);
  revalidatePath("/investidor/alertas");
}
