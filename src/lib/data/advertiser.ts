import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser, type CurrentUser } from "./auth";

export type BrokerRecord = {
  profile_id: string;
  display_name: string;
  slug: string;
  creci: string;
  creci_uf: string;
  creci_status: "pending" | "approved" | "rejected";
  creci_rejection_reason: string | null;
  creci_submitted_at: string | null;
  city_id: string | null;
  agency_id: string | null;
  bio: string | null;
  show_exact_address_default: boolean;
  is_sample: boolean;
};

export type OwnerRecord = {
  profile_id: string;
  display_name: string;
  cpf_hash: string | null;
  ownership_declared_at: string | null;
  is_sample: boolean;
};

export type AdvertiserSummary = {
  plan: { id: string; name: string; max_active_listings: number | null; weekly_boosts: number; boost_band: string; feed_videos?: boolean } | null;
  active_listings: number;
  boosts_used: number;
  boosts_shared_with_agency: boolean;
};

export type Advertiser = {
  user: CurrentUser;
  profile: { phone: string | null; phone_verified_at: string | null; city_id: string | null; full_name: string | null };
  kind: "broker" | "owner" | null;
  broker: BrokerRecord | null;
  owner: OwnerRecord | null;
  displayName: string;
};

/** Dados do anunciante logado. Lê pelo servidor (as colunas privadas não são expostas ao navegador). */
export const getAdvertiser = cache(async (): Promise<Advertiser | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const admin = createAdminClient();
  const [{ data: profile }, { data: broker }, { data: owner }] = await Promise.all([
    admin.from("profiles").select("phone, phone_verified_at, city_id, full_name").eq("id", user.id).single(),
    admin
      .from("brokers")
      .select("profile_id, display_name, slug, creci, creci_uf, creci_status, creci_rejection_reason, creci_submitted_at, city_id, agency_id, bio, show_exact_address_default, is_sample")
      .eq("profile_id", user.id)
      .maybeSingle(),
    admin.from("owners").select("profile_id, display_name, cpf_hash, ownership_declared_at, is_sample").eq("profile_id", user.id).maybeSingle(),
  ]);
  return {
    user,
    profile: profile ?? { phone: null, phone_verified_at: null, city_id: null, full_name: null },
    kind: broker ? "broker" : owner ? "owner" : null,
    broker: (broker as BrokerRecord | null) ?? null,
    owner: (owner as OwnerRecord | null) ?? null,
    displayName: broker?.display_name ?? owner?.display_name ?? user.fullName ?? "Anunciante",
  };
});

/** Para as páginas do painel: exige login e cadastro de anunciante */
export async function requireAdvertiser(): Promise<Advertiser & { kind: "broker" | "owner" }> {
  const adv = await getAdvertiser();
  if (!adv) redirect("/entrar?voltar=/painel");
  if (!adv.kind) redirect("/painel/cadastro");
  return adv as Advertiser & { kind: "broker" | "owner" };
}

export async function advertiserSummary(): Promise<AdvertiserSummary> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_advertiser_summary");
  if (error) throw error;
  return data as AdvertiserSummary;
}

/** Pode publicar? Devolve o motivo quando não pode */
export function publishBlocker(adv: Advertiser): string | null {
  if (adv.kind === "broker") {
    if (adv.broker?.creci_status === "pending") return "Seu CRECI está em análise. Você já pode preparar os anúncios; eles entram no ar depois da aprovação.";
    if (adv.broker?.creci_status === "rejected") return "Seu CRECI não foi aprovado. Veja o motivo em Meu cadastro e envie de novo.";
  }
  return null;
}
