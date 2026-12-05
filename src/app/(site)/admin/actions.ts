"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";

async function emailOf(profileId: string): Promise<string | null> {
  const { data } = await createAdminClient().auth.admin.getUserById(profileId);
  return data.user?.email ?? null;
}

const reviewSchema = z.object({
  profileId: z.uuid(),
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(500).optional(),
});

export async function reviewCreci(formData: FormData) {
  const admin = await requireAdmin();
  const d = reviewSchema.parse({
    profileId: formData.get("profileId"),
    decision: formData.get("decision"),
    reason: formData.get("reason") || undefined,
  });
  if (d.decision === "reject" && !d.reason) throw new Error("Informe o motivo da reprovação");

  const db = createAdminClient();
  const { data: broker } = await db
    .from("brokers")
    .update({
      creci_status: d.decision === "approve" ? "approved" : "rejected",
      creci_reviewed_by: admin.id,
      creci_reviewed_at: new Date().toISOString(),
      creci_rejection_reason: d.decision === "reject" ? d.reason : null,
    })
    .eq("profile_id", d.profileId)
    .select("display_name, creci, creci_uf")
    .single();
  // Programa Fundador: os primeiros corretores aprovados ganham o Destaque (o banco garante o limite de vagas)
  let founder: { granted: boolean; until?: string } = { granted: false };
  if (d.decision === "approve" && broker) {
    const { data, error } = await db.rpc("grant_founder", { p_profile: d.profileId });
    if (error) console.error("[fundador]", error);
    else founder = data as typeof founder;
  }

  await db.from("audit_log").insert({
    actor_id: admin.id,
    action: d.decision === "approve" ? "creci_approved" : "creci_rejected",
    target_table: "brokers",
    target_id: d.profileId,
    details: { reason: d.reason ?? null, creci: broker?.creci, uf: broker?.creci_uf, founder: founder.granted },
  });

  const to = await emailOf(d.profileId);
  if (to) {
    await sendEmail({
      to,
      profileId: d.profileId,
      template: d.decision === "approve" ? "creci_approved" : "creci_rejected",
      subject: d.decision === "approve" ? "Seu CRECI foi verificado" : "Não conseguimos verificar seu CRECI",
      text:
        d.decision === "approve"
          ? `Olá, ${broker?.display_name}. Seu CRECI foi verificado e seus anúncios já podem entrar no ar.` +
            (founder.granted && founder.until
              ? `\n\nVocê está entre os primeiros corretores do Programa Fundador: o plano Destaque é seu, grátis, até ${new Date(founder.until).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Não pedimos cartão.`
              : "") +
            `\n\n${SITE.url}/painel`
          : `Olá, ${broker?.display_name}. Não conseguimos verificar seu CRECI. Motivo: ${d.reason}\n\nCorrija e envie de novo em ${SITE.url}/painel/cadastro`,
    });
  }
  revalidatePath("/admin", "layout");
}

const moderationSchema = z.object({
  listingId: z.uuid(),
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(500).optional(),
});

export async function moderateListing(formData: FormData) {
  const admin = await requireAdmin();
  const d = moderationSchema.parse({
    listingId: formData.get("listingId"),
    decision: formData.get("decision"),
    reason: formData.get("reason") || undefined,
  });
  if (d.decision === "reject" && !d.reason) throw new Error("Informe o motivo da reprovação");
  const db = createAdminClient();
  const now = new Date();
  const update =
    d.decision === "approve"
      ? {
          status: "active",
          paused_reason: null,
          moderation_note: null,
          published_at: now.toISOString(),
          confirmed_at: now.toISOString(),
          expires_at: new Date(now.getTime() + 30 * 86400_000).toISOString(),
        }
      : { status: "paused", paused_reason: "moderation", moderation_note: d.reason };
  const { data: listing } = await db
    .from("listings")
    .update(update)
    .eq("id", d.listingId)
    .eq("status", "pending_review")
    .select("advertiser_id, title")
    .single();
  await db.from("audit_log").insert({
    actor_id: admin.id,
    action: d.decision === "approve" ? "listing_approved" : "listing_rejected",
    target_table: "listings",
    target_id: d.listingId,
    details: { reason: d.reason ?? null },
  });
  if (listing) {
    const to = await emailOf(listing.advertiser_id);
    if (to) {
      await sendEmail({
        to,
        profileId: listing.advertiser_id,
        template: d.decision === "approve" ? "listing_approved" : "listing_rejected",
        subject: d.decision === "approve" ? "Seu anúncio está no ar" : "Seu anúncio precisa de ajustes",
        text:
          d.decision === "approve"
            ? `O anúncio "${listing.title}" foi aprovado e já aparece nas buscas.\n\n${SITE.url}/painel/imoveis`
            : `O anúncio "${listing.title}" precisa de ajustes antes de entrar no ar: ${d.reason}\n\nEdite em ${SITE.url}/painel/imoveis`,
      });
    }
  }
  revalidatePath("/admin", "layout");
}
