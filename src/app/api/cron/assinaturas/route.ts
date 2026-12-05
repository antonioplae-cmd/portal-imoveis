import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { safeEqual } from "@/lib/server/hash";
import { cancelAtProviders } from "@/lib/payment/events";
import { SITE } from "@/config/site";

/**
 * Job diário de assinaturas:
 * 1. ativa trocas de plano agendadas que já foram pagas;
 * 2. encerra assinaturas vencidas (inclusive o fim do Programa Fundador) e aplica o
 *    limite de anúncios do plano que passa a valer;
 * 3. avisa por e-mail quem sai do Programa Fundador em 7 dias.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();

  const { data, error } = await db.rpc("run_subscription_maintenance");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const result = data as { activated: number; expired: number; cancel: { provider: string; id: string }[] };
  await cancelAtProviders(result.cancel);

  const weekAhead = new Date(Date.now() + 7 * 86400_000).toISOString();
  const { data: ending } = await db
    .from("subscriptions")
    .select("id, profile_id, current_period_end")
    .eq("provider", "founder")
    .in("status", ["active", "trialing"])
    .is("founder_reminded_at", null)
    .lte("current_period_end", weekAhead);

  let reminded = 0;
  for (const s of ending ?? []) {
    if (!s.profile_id) continue;
    const { data: user } = await db.auth.admin.getUserById(s.profile_id);
    if (user.user?.email) {
      const until = new Date(s.current_period_end!).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      await sendEmail({
        to: user.user.email,
        profileId: s.profile_id,
        template: "founder_ending",
        subject: "Seu plano Destaque grátis termina em 7 dias",
        text:
          `O benefício do Programa Fundador termina em ${until}. Depois disso sua conta volta para o plano Grátis ` +
          `(5 anúncios ativos; os mais recentes continuam no ar e você escolhe quais manter).\n\n` +
          `Para continuar com o Destaque ou escolher outro plano, a primeira cobrança só vence em ${until}: ${SITE.url}/painel/assinatura`,
      });
    }
    await db.from("subscriptions").update({ founder_reminded_at: new Date().toISOString() }).eq("id", s.id);
    reminded++;
  }

  return NextResponse.json({ activated: result.activated, expired: result.expired, founderReminders: reminded });
}
