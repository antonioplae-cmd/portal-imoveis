"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/data/admin";
import { flagDuplicates } from "@/lib/server/duplicates";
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
  if (listing && d.decision === "approve") await flagDuplicates(d.listingId);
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

// ---------------------------------------------------------------------
// Visitantes: identidade, antecedentes e denúncias
// ---------------------------------------------------------------------
const identitySchema = z.object({
  profileId: z.uuid(),
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(500).optional(),
});

export async function reviewVisitorIdentity(formData: FormData) {
  const admin = await requireAdmin();
  const d = identitySchema.parse({ profileId: formData.get("profileId"), decision: formData.get("decision"), reason: formData.get("reason") || undefined });
  if (d.decision === "reject" && !d.reason) throw new Error("Informe o motivo");
  const db = createAdminClient();
  await db
    .from("visitor_verifications")
    .update({
      status: d.decision === "approve" ? "approved" : "rejected",
      rejection_reason: d.decision === "reject" ? d.reason : null,
      reviewed_by: admin.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq("profile_id", d.profileId);
  await db.from("audit_log").insert({ actor_id: admin.id, action: `visitor_identity_${d.decision}`, target_table: "visitor_verifications", target_id: d.profileId, details: { reason: d.reason ?? null } });
  const to = await emailOf(d.profileId);
  if (to) {
    await sendEmail({
      to,
      profileId: d.profileId,
      template: d.decision === "approve" ? "visitor_identity_approved" : "visitor_identity_rejected",
      subject: d.decision === "approve" ? "Sua identidade foi confirmada" : "Não conseguimos confirmar sua identidade",
      text: d.decision === "approve"
        ? `Sua identidade foi confirmada. Você já pode agendar visitas pelo portal.\n\n${SITE.url}/conta/visitas`
        : `Não conseguimos confirmar sua identidade. Motivo: ${d.reason}\n\nEnvie de novo em ${SITE.url}/conta/verificacao`,
    });
  }
  revalidatePath("/admin", "layout");
}

const backgroundSchema = z.object({ checkId: z.uuid(), decision: z.enum(["clear", "denied"]) });

export async function reviewBackgroundCheck(formData: FormData) {
  const admin = await requireAdmin();
  const d = backgroundSchema.parse({ checkId: formData.get("checkId"), decision: formData.get("decision") });
  const db = createAdminClient();
  const now = new Date();
  const { data: check } = await db
    .from("background_checks")
    .update({
      status: d.decision,
      // o detalhe do que foi encontrado não fica guardado depois da decisão
      findings: null,
      reviewed_by: admin.id,
      reviewed_at: now.toISOString(),
      completed_at: now.toISOString(),
      expires_at: d.decision === "clear" ? new Date(now.getTime() + 90 * 86400_000).toISOString() : null,
    })
    .eq("id", d.checkId)
    .eq("status", "review")
    .select("profile_id")
    .single();
  if (!check) return;
  await db.from("audit_log").insert({ actor_id: admin.id, action: `background_${d.decision}`, target_table: "background_checks", target_id: d.checkId });
  const to = await emailOf(check.profile_id);
  if (to) {
    await sendEmail({
      to,
      profileId: check.profile_id,
      template: "background_reviewed",
      subject: "Resultado da conferência de antecedentes",
      text: d.decision === "clear"
        ? `A conferência foi concluída e as visitas que exigem antecedentes estão liberadas por 90 dias.\n\n${SITE.url}/conta/visitas`
        : `Não foi possível liberar visitas a anunciantes que exigem a conferência de antecedentes. As demais visitas continuam liberadas.\n\nSe acha que houve engano (por exemplo, um homônimo), responda este e-mail.`,
    });
  }
  revalidatePath("/admin", "layout");
}

const visitorReportSchema = z.object({ reportId: z.uuid(), decision: z.enum(["block", "dismiss"]) });

export async function resolveVisitorReport(formData: FormData) {
  const admin = await requireAdmin();
  const d = visitorReportSchema.parse({ reportId: formData.get("reportId"), decision: formData.get("decision") });
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data: report } = await db
    .from("visitor_reports")
    .update({ status: d.decision === "block" ? "resolved" : "dismissed", resolved_by: admin.id, resolved_at: now })
    .eq("id", d.reportId)
    .select("visitor_id, reason")
    .single();
  if (!report) return;
  if (d.decision === "block") {
    await db.from("visitor_verifications").update({ blocked_at: now, blocked_reason: report.reason }).eq("profile_id", report.visitor_id);
    // Visitas futuras dessa pessoa são canceladas
    await db
      .from("visits")
      .update({ status: "cancelled", cancelled_by: admin.id, response_note: "Cancelada pela equipe do portal." })
      .eq("visitor_id", report.visitor_id)
      .in("status", ["requested", "awaiting_owner", "confirmed"])
      .gt("scheduled_at", now);
  }
  await db.from("audit_log").insert({ actor_id: admin.id, action: `visitor_report_${d.decision}`, target_table: "visitor_reports", target_id: d.reportId, details: { visitor: report.visitor_id } });
  revalidatePath("/admin", "layout");
}

// ---------------------------------------------------------------------
// Avaliações denunciadas
// ---------------------------------------------------------------------
const reviewReportSchema = z.object({
  reviewId: z.uuid(),
  decision: z.enum(["remove", "keep"]),
  reason: z.string().trim().max(500).optional(),
});

export async function moderateReview(formData: FormData) {
  const admin = await requireAdmin();
  const d = reviewReportSchema.parse({ reviewId: formData.get("reviewId"), decision: formData.get("decision"), reason: formData.get("reason") || undefined });
  const db = createAdminClient();
  const now = new Date().toISOString();
  if (d.decision === "remove") {
    if (!d.reason) throw new Error("Informe o motivo");
    await db.from("broker_reviews").update({ status: "removed", removed_reason: d.reason, removed_by: admin.id, removed_at: now }).eq("id", d.reviewId);
  }
  await db
    .from("review_reports")
    .update({ status: d.decision === "remove" ? "resolved" : "dismissed", resolved_by: admin.id, resolved_at: now })
    .eq("review_id", d.reviewId)
    .eq("status", "open");
  await db.from("audit_log").insert({ actor_id: admin.id, action: `review_${d.decision}`, target_table: "broker_reviews", target_id: d.reviewId, details: { reason: d.reason ?? null } });
  revalidatePath("/admin", "layout");
  revalidatePath("/c/[slug]", "page");
}
