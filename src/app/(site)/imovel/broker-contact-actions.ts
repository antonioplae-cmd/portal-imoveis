"use server";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { brokerContact, type BrokerContact } from "@/lib/data/broker-contact";
import { requestIpHash } from "@/lib/server/request";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { BROKER_CONTACT_RULES } from "@/config/rules";

export type RevealResult = { ok: true; contact: BrokerContact } | { ok: false; error: string };

/**
 * "Ver telefone" do corretor: devolve o contato público e conta um phone_reveal nas
 * estatísticas do anúncio. Limite por IP para dificultar a coleta automática de telefones.
 */
export async function revealBrokerContact(brokerId: string, listingId: string | null): Promise<RevealResult> {
  if (!z.uuid().safeParse(brokerId).success || (listingId && !z.uuid().safeParse(listingId).success)) return { ok: false, error: "Corretor não encontrado." };
  const ip = await requestIpHash();
  if (!(await withinRateLimit(`broker-reveal:${ip}`, 3600, BROKER_CONTACT_RULES.maxRevealsPerIpPerHour))) {
    return { ok: false, error: "Você abriu muitos contatos em pouco tempo. Tente de novo mais tarde." };
  }
  const db = createAdminClient();
  let listing: { id: string; title: string; is_sample: boolean } | null = null;
  if (listingId) {
    const { data } = await db.from("listings").select("id, title, is_sample, advertiser_id, status").eq("id", listingId).maybeSingle();
    if (data && data.advertiser_id === brokerId && data.status === "active") listing = data;
  }
  const { contact, isSample } = await brokerContact(brokerId, listing ? { title: listing.title, code: listing.id.slice(0, 8).toUpperCase() } : null);
  if (isSample) return { ok: false, error: "Corretor de exemplo: o contato não é divulgado." };
  if (!contact) return { ok: false, error: "Corretor não encontrado." };

  // Uma contagem por pessoa e anúncio por dia (recarregar a página não infla a estatística)
  if (listing && !listing.is_sample && (await withinRateLimit(`broker-reveal-count:${ip}:${listing.id}`, 86400, 1))) {
    await db.from("events").insert({ listing_id: listing.id, advertiser_id: brokerId, type: "phone_reveal", session_hash: ip });
  }
  return { ok: true, contact };
}
