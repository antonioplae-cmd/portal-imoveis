import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { notifyWhatsApp } from "@/lib/notify/whatsapp";
import { safeEqual } from "@/lib/server/hash";
import { LISTING_RULES } from "@/config/rules";
import { SITE } from "@/config/site";

/**
 * Job diário (Vercel Cron): pausa anúncios não confirmados em 30 dias e avisa
 * por e-mail (e pelo WhatsApp, para quem autorizou) os que vencem nos próximos dias. Também apaga registros de contas excluídas há mais de 5 anos. A Vercel envia "Authorization: Bearer CRON_SECRET".
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const db = createAdminClient();
  const { data: expired, error } = await db.rpc("expire_listings");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Lembretes: vencem em até N dias e ainda não foram avisados desde a última confirmação
  const until = new Date(Date.now() + LISTING_RULES.expiryReminderDays * 86400_000).toISOString();
  const { data: soon } = await db
    .from("listings")
    .select("id, title, advertiser_id, expires_at, confirmed_at")
    .eq("status", "active")
    .eq("is_sample", false)
    .lte("expires_at", until);

  let reminded = 0;
  for (const l of soon ?? []) {
    const { count } = await db
      .from("notifications_log")
      .select("id", { count: "exact", head: true })
      .eq("template", "listing_expiring")
      .eq("profile_id", l.advertiser_id)
      .contains("payload", { listing_id: l.id })
      .gte("sent_at", l.confirmed_at ?? "1970-01-01");
    if (count) continue;
    const { data: user } = await db.auth.admin.getUserById(l.advertiser_id);
    if (!user.user?.email) continue;
    const date = new Date(l.expires_at!).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    await sendEmail({
      to: user.user.email,
      profileId: l.advertiser_id,
      template: "listing_expiring",
      payload: { listing_id: l.id },
      subject: "Seu anúncio ainda está disponível?",
      text: `O anúncio "${l.title}" sai do ar em ${date} se não for confirmado.\n\nConfirme com um clique em ${SITE.url}/painel/imoveis`,
    });
    await notifyWhatsApp(l.advertiser_id, "listingExpiring", [l.title, date, `${SITE.url}/painel/imoveis`], { listing_id: l.id });
    reminded++;
  }
  // LGPD: registros mínimos de contas excluídas saem depois de 5 anos
  const { data: purged } = await db.rpc("purge_account_deletions");
  return NextResponse.json({ expired, reminded, purged });
}
