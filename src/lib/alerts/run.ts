import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { formatBRL } from "@/lib/format";
import { listingUrl } from "@/lib/urls";
import type { ListingCard } from "@/lib/domain/types";
import { RULES } from "@/config/rules";
import { SITE } from "@/config/site";

/**
 * Job de alertas.
 * - "daily": recalcula o selo de preço de tudo, envia os alertas de investidor (inclusive os
 *   imediatos, como garantia caso o job de 5 em 5 minutos não esteja ligado) e as buscas salvas.
 * - "immediate": só os alertas dos planos com aviso imediato.
 * Cada imóvel vai uma vez só para cada alerta (tabela alert_deliveries).
 */
export type AlertRunResult = { priceGroups?: number; investorEmails: number; searchEmails: number; listings: number };

const MAX_PER_EMAIL = 10;

type Admin = ReturnType<typeof createAdminClient>;

async function emailOf(db: Admin, profileId: string, cache: Map<string, string | null>): Promise<string | null> {
  if (!cache.has(profileId)) {
    const { data } = await db.auth.admin.getUserById(profileId);
    cache.set(profileId, data.user?.email ?? null);
  }
  return cache.get(profileId)!;
}

async function cards(db: Admin, ids: string[]): Promise<Map<string, ListingCard>> {
  if (!ids.length) return new Map();
  const { data, error } = await db.from("listing_cards").select("*").in("id", ids);
  if (error) throw error;
  return new Map(((data ?? []) as ListingCard[]).map((c) => [c.id, c]));
}

function group<T extends Record<K, string>, K extends keyof T>(rows: T[], key: K): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) out.set(r[key], [...(out.get(r[key]) ?? []), r]);
  return out;
}

const abs = (path: string) => new URL(path, SITE.url).toString();
const priceLine = (c: ListingCard) => `${formatBRL(c.price_cents)}${c.purpose === "rent" ? "/mês" : ""}`;

export async function runAlerts(frequency: "daily" | "immediate"): Promise<AlertRunResult> {
  const db = createAdminClient();
  const result: AlertRunResult = { investorEmails: 0, searchEmails: 0, listings: 0 };
  const emails = new Map<string, string | null>();

  if (frequency === "daily") {
    const { data, error } = await db.rpc("refresh_all_price_evals");
    if (error) throw error;
    result.priceGroups = data as number;
  }

  // 1. Investidores
  const { data: inv, error: invErr } = await db.rpc("investor_alert_matches", {
    p_frequencies: frequency === "daily" ? ["daily", "immediate"] : ["immediate"],
    p_below_ratio: RULES.priceBadge.belowRatio,
    p_min_comparables: RULES.priceBadge.minComparables,
  });
  if (invErr) throw invErr;
  const invRows = (inv ?? []) as { alert_id: string; profile_id: string; listing_id: string; discount_pct: number }[];
  const invCards = await cards(db, [...new Set(invRows.map((r) => r.listing_id))]);

  for (const [alertId, rows] of group(invRows, "alert_id")) {
    const to = await emailOf(db, rows[0].profile_id, emails);
    const shown = rows.filter((r) => invCards.has(r.listing_id)).slice(0, MAX_PER_EMAIL);
    if (to && shown.length) {
      const city = invCards.get(shown[0].listing_id)!.city_name;
      const lines = shown.map((r) => {
        const c = invCards.get(r.listing_id)!;
        return `- ${c.title}\n  ${priceLine(c)} · ${Number(r.discount_pct).toLocaleString("pt-BR")}% abaixo da mediana de ${c.price_comparables} imóveis parecidos em ${c.neighborhood_name}\n  Análise: ${abs(`/investidor/imovel/${c.id}`)}`;
      });
      const more = rows.length - shown.length;
      await sendEmail({
        to,
        profileId: rows[0].profile_id,
        template: "investor_alert",
        subject: `${rows.length} ${rows.length === 1 ? "imóvel abaixo da média" : "imóveis abaixo da média"} em ${city}`,
        text:
          `Novos imóveis no seu alerta de oportunidades:\n\n${lines.join("\n\n")}\n\n` +
          (more > 0 ? `E mais ${more} em ${abs("/investidor/oportunidades")}\n\n` : "") +
          `Gerenciar alertas: ${abs("/investidor/alertas")}\n\n` +
          "Estimativas feitas com os anúncios do site. Não são recomendação de investimento.",
        payload: { alert_id: alertId, listings: rows.length },
      });
      result.investorEmails++;
    }
    await db.from("alert_deliveries").upsert(
      rows.map((r) => ({ alert_kind: "investor", alert_id: alertId, listing_id: r.listing_id })),
      { onConflict: "alert_kind,alert_id,listing_id", ignoreDuplicates: true },
    );
    await db.from("investor_alerts").update({ last_run_at: new Date().toISOString() }).eq("id", alertId);
    result.listings += rows.length;
  }

  // 2. Buscas salvas (só no diário)
  if (frequency === "daily") {
    const { data: ss, error: ssErr } = await db.rpc("saved_search_matches");
    if (ssErr) throw ssErr;
    const ssRows = (ss ?? []) as { search_id: string; profile_id: string; listing_id: string }[];
    const ssCards = await cards(db, [...new Set(ssRows.map((r) => r.listing_id))]);
    const ids = [...new Set(ssRows.map((r) => r.search_id))];
    const { data: searches } = ids.length ? await db.from("saved_searches").select("id, name, query").in("id", ids) : { data: [] };
    const byId = new Map((searches ?? []).map((s) => [s.id, s]));

    for (const [searchId, rows] of group(ssRows, "search_id")) {
      const s = byId.get(searchId);
      const to = await emailOf(db, rows[0].profile_id, emails);
      const shown = rows.filter((r) => ssCards.has(r.listing_id)).slice(0, MAX_PER_EMAIL);
      if (s && to && shown.length) {
        const lines = shown.map((r) => {
          const c = ssCards.get(r.listing_id)!;
          return `- ${c.title}\n  ${priceLine(c)} · ${c.neighborhood_name}\n  ${abs(listingUrl(c))}`;
        });
        await sendEmail({
          to,
          profileId: rows[0].profile_id,
          template: "saved_search",
          subject: `${rows.length} ${rows.length === 1 ? "imóvel novo" : "imóveis novos"}: ${s.name}`,
          text:
            `Imóveis novos na sua busca "${s.name}":\n\n${lines.join("\n\n")}\n\n` +
            `Ver todos: ${abs(`/busca?${s.query}&ordem=recentes`)}\n` +
            `Desligar este aviso: ${abs("/conta/alertas")}`,
          payload: { search_id: searchId, listings: rows.length },
        });
        result.searchEmails++;
      }
      await db.from("alert_deliveries").upsert(
        rows.map((r) => ({ alert_kind: "search", alert_id: searchId, listing_id: r.listing_id })),
        { onConflict: "alert_kind,alert_id,listing_id", ignoreDuplicates: true },
      );
      await db.from("saved_searches").update({ last_notified_at: new Date().toISOString() }).eq("id", searchId);
      result.listings += rows.length;
    }
  }
  return result;
}
