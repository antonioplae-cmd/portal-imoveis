"use server";

import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { createClient } from "@/lib/supabase/server";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { containsContactInfo } from "@/lib/domain/text";
import { MODERATION_RULES, REPORT_REASONS } from "@/lib/domain/moderation";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";

export type ReportState = { ok?: boolean; error?: string; login?: boolean };

const schema = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS, ...(keyof typeof REPORT_REASONS)[]], "Escolha o motivo"),
  details: z.string().trim().max(1000, "Até 1000 caracteres").optional().default(""),
});

/** Denúncia de anúncio (precisa estar logado; uma aberta por pessoa e anúncio) */
export async function reportListing(listingId: string, _: ReportState, formData: FormData): Promise<ReportState> {
  const user = await getCurrentUser();
  if (!user) return { login: true };
  if (!z.uuid().safeParse(listingId).success) return { error: "Anúncio não encontrado." };
  const parsed = schema.safeParse({ reason: formData.get("reason"), details: formData.get("details") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (parsed.data.reason === "other" && parsed.data.details.length < 5) return { error: "Conte o que está errado." };
  if (!(await withinRateLimit(`report:${user.id}`, 86400, MODERATION_RULES.maxReportsPerDay))) {
    return { error: "Você enviou muitas denúncias hoje. Tente de novo amanhã." };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("reports").insert({
    listing_id: listingId,
    reporter_profile_id: user.id,
    reason: parsed.data.reason,
    // Telefone ou link no texto não ajudam a moderação e podem expor alguém
    details: parsed.data.details && !containsContactInfo(parsed.data.details) ? parsed.data.details : parsed.data.details ? "[texto removido: tinha telefone ou link]" : null,
  });
  if (error) {
    if (error.code === "23505") return { error: "Você já denunciou este anúncio. A equipe está analisando." };
    return { error: "Não foi possível enviar agora. Tente de novo." };
  }
  for (const to of (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean)) {
    await sendEmail({ to, template: "admin_listing_report", subject: "Nova denúncia de anúncio", text: `Motivo: ${REPORT_REASONS[parsed.data.reason]}\n\n${SITE.url}/admin/denuncias` });
  }
  return { ok: true };
}
