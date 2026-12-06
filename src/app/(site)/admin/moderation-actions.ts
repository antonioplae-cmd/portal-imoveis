"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailOf } from "@/lib/server/users";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";
import { deleteAccount } from "@/lib/server/account";

type Db = ReturnType<typeof createAdminClient>;

/** Tira o anúncio do ar por moderação. O anunciante corrige e reenvia; volta pela fila de revisão. */
async function pauseForModeration(db: Db, adminId: string, listingId: string, note: string, action: string) {
  const { data: listing } = await db
    .from("listings")
    .update({ status: "paused", paused_reason: "moderation", moderation_note: note })
    .eq("id", listingId)
    .in("status", ["active", "pending_review", "paused"])
    .select("advertiser_id, title")
    .maybeSingle();
  await db.from("audit_log").insert({ actor_id: adminId, action, target_table: "listings", target_id: listingId, details: { note } });
  if (!listing) return;
  const to = await emailOf(listing.advertiser_id);
  if (to) {
    await sendEmail({
      to,
      profileId: listing.advertiser_id,
      template: "listing_paused_moderation",
      subject: "Seu anúncio saiu do ar para revisão",
      text: `O anúncio "${listing.title}" saiu do ar: ${note}\n\nCorrija e publique de novo em ${SITE.url}/painel/imoveis. Ele volta depois de uma revisão rápida.`,
    });
  }
}

// ---------------------------------------------------------------------
// Denúncias
// ---------------------------------------------------------------------
const reportSchema = z.object({
  listingId: z.uuid(),
  decision: z.enum(["pause", "dismiss"]),
  note: z.string().trim().max(500).optional(),
});

export async function resolveListingReports(formData: FormData) {
  const admin = await requireAdmin();
  const d = reportSchema.parse({ listingId: formData.get("listingId"), decision: formData.get("decision"), note: formData.get("note") || undefined });
  if (d.decision === "pause" && !d.note) redirect("/admin/denuncias?erro=motivo");
  const db = createAdminClient();
  if (d.decision === "pause") await pauseForModeration(db, admin.id, d.listingId, d.note!, "listing_paused_report");
  await db
    .from("reports")
    .update({ status: d.decision === "pause" ? "resolved" : "dismissed", resolved_by: admin.id, resolved_at: new Date().toISOString(), resolution_note: d.note ?? null })
    .eq("listing_id", d.listingId)
    .eq("status", "open");
  if (d.decision === "dismiss") await db.from("audit_log").insert({ actor_id: admin.id, action: "listing_reports_dismissed", target_table: "listings", target_id: d.listingId, details: { note: d.note ?? null } });
  revalidatePath("/admin", "layout");
}

// ---------------------------------------------------------------------
// Duplicados
// ---------------------------------------------------------------------
const dupSchema = z.object({
  flagId: z.uuid(),
  decision: z.enum(["dismiss", "pause"]),
  pauseListingId: z.uuid().optional(),
});

export async function resolveDuplicate(formData: FormData) {
  const admin = await requireAdmin();
  const d = dupSchema.parse({ flagId: formData.get("flagId"), decision: formData.get("decision"), pauseListingId: formData.get("pauseListingId") || undefined });
  const db = createAdminClient();
  const { data: flag } = await db.from("duplicate_flags").select("listing_id, other_listing_id, status").eq("id", d.flagId).single();
  if (!flag || flag.status !== "open") return revalidatePath("/admin/duplicados");
  if (d.decision === "pause") {
    const target = d.pauseListingId;
    if (!target || (target !== flag.listing_id && target !== flag.other_listing_id)) throw new Error("Escolha qual anúncio pausar");
    const other = target === flag.listing_id ? flag.other_listing_id : flag.listing_id;
    await pauseForModeration(db, admin.id, target, `Anúncio repetido: o mesmo imóvel já está publicado (código ${other.slice(0, 8).toUpperCase()}).`, "listing_paused_duplicate");
  }
  await db
    .from("duplicate_flags")
    .update({ status: d.decision === "pause" ? "confirmed" : "dismissed", reviewed_by: admin.id, reviewed_at: new Date().toISOString() })
    .eq("id", d.flagId);
  if (d.decision === "dismiss") await db.from("audit_log").insert({ actor_id: admin.id, action: "duplicate_dismissed", target_table: "duplicate_flags", target_id: d.flagId });
  revalidatePath("/admin", "layout");
}

// ---------------------------------------------------------------------
// Leads contestados: aceito = não conta nas estatísticas do anunciante
// ---------------------------------------------------------------------
const disputeSchema = z.object({
  leadId: z.uuid(),
  decision: z.enum(["accepted", "rejected"]),
  note: z.string().trim().max(500).optional(),
});

export async function resolveLeadDispute(formData: FormData) {
  const admin = await requireAdmin();
  const d = disputeSchema.parse({ leadId: formData.get("leadId"), decision: formData.get("decision"), note: formData.get("note") || undefined });
  const db = createAdminClient();
  const { data: lead } = await db
    .from("leads")
    .update({ dispute_status: d.decision, dispute_resolved_at: new Date().toISOString(), dispute_resolved_by: admin.id, dispute_note: d.note ?? null })
    .eq("id", d.leadId)
    .eq("dispute_status", "open")
    .select("advertiser_id, buyer_name")
    .maybeSingle();
  await db.from("audit_log").insert({ actor_id: admin.id, action: `lead_dispute_${d.decision}`, target_table: "leads", target_id: d.leadId, details: { note: d.note ?? null } });
  if (lead) {
    const to = await emailOf(lead.advertiser_id);
    if (to) {
      await sendEmail({
        to,
        profileId: lead.advertiser_id,
        template: `lead_dispute_${d.decision}`,
        subject: d.decision === "accepted" ? "Contestação aceita" : "Contestação não aceita",
        text:
          (d.decision === "accepted"
            ? `A contestação do contato de ${lead.buyer_name} foi aceita: ele não conta nas suas estatísticas.`
            : `A contestação do contato de ${lead.buyer_name} não foi aceita: o telefone foi confirmado por código.`) +
          (d.note ? `\n\nObservação da equipe: ${d.note}` : "") +
          `\n\n${SITE.url}/painel/leads`,
      });
    }
  }
  revalidatePath("/admin", "layout");
}

// ---------------------------------------------------------------------
// Usuários: suspender (bloqueia o login e tira os anúncios do ar) e plano cortesia
// ---------------------------------------------------------------------
const suspendSchema = z.object({
  profileId: z.uuid(),
  decision: z.enum(["suspend", "restore"]),
  reason: z.string().trim().min(5).max(300).optional(),
});

export async function setUserSuspension(formData: FormData) {
  const admin = await requireAdmin();
  const d = suspendSchema.parse({ profileId: formData.get("profileId"), decision: formData.get("decision"), reason: formData.get("reason") || undefined });
  const back = `/admin/usuarios?q=${encodeURIComponent(String(formData.get("q") ?? ""))}`;
  if (d.profileId === admin.id) redirect(`${back}&erro=proprio`);
  if (d.decision === "suspend" && !d.reason) redirect(`${back}&erro=motivo`);
  const db = createAdminClient();
  const { data: target } = await db.from("profiles").select("role").eq("id", d.profileId).single();
  if (target?.role === "admin") redirect(`${back}&erro=admin`);

  if (d.decision === "suspend") {
    await db.auth.admin.updateUserById(d.profileId, { ban_duration: "876000h" });
    await db.from("profiles").update({ suspended_at: new Date().toISOString(), suspended_reason: d.reason }).eq("id", d.profileId);
    const { data: listings } = await db.from("listings").select("id").eq("advertiser_id", d.profileId).in("status", ["active", "pending_review"]);
    if (listings?.length) {
      await db.from("listings").update({ status: "paused", paused_reason: "moderation", moderation_note: "Conta suspensa pela equipe." }).in("id", listings.map((l) => l.id));
    }
    // Visitas futuras dessa pessoa ou nos anúncios dela são canceladas
    await db
      .from("visits")
      .update({ status: "cancelled", cancelled_by: admin.id, response_note: "Cancelada pela equipe." })
      .or(`visitor_id.eq.${d.profileId},advertiser_id.eq.${d.profileId}`)
      .in("status", ["requested", "awaiting_owner", "confirmed"])
      .gt("scheduled_at", new Date().toISOString());
  } else {
    await db.auth.admin.updateUserById(d.profileId, { ban_duration: "none" });
    await db.from("profiles").update({ suspended_at: null, suspended_reason: null }).eq("id", d.profileId);
  }
  await db.from("audit_log").insert({ actor_id: admin.id, action: `user_${d.decision}`, target_table: "profiles", target_id: d.profileId, details: { reason: d.reason ?? null } });
  revalidatePath("/admin/usuarios");
  redirect(`${back}&ok=${d.decision}`);
}

/** Pedido de exclusão que chegou por e-mail (LGPD): a equipe confere a identidade e exclui. Precisa digitar o e-mail. */
export async function adminDeleteAccount(formData: FormData) {
  const admin = await requireAdmin();
  const profileId = z.uuid().parse(formData.get("profileId"));
  const back = `/admin/usuarios?q=${encodeURIComponent(String(formData.get("q") ?? ""))}`;
  if (profileId === admin.id) redirect(`${back}&erro=proprio`);
  const email = await emailOf(profileId);
  if (!email || String(formData.get("confirmEmail") ?? "").trim().toLowerCase() !== email.toLowerCase()) redirect(`${back}&erro=confirmar`);
  const result = await deleteAccount(profileId, "admin");
  if (!result.ok) redirect(`${back}&erro=${result.code}`);
  await createAdminClient().from("audit_log").insert({ actor_id: admin.id, action: "account_deleted", target_table: "profiles", target_id: profileId });
  revalidatePath("/admin", "layout");
  redirect(`${back}&ok=excluida`);
}

const courtesySchema = z.object({
  profileId: z.uuid(),
  planId: z.string().min(1).max(40),
  months: z.coerce.number().int().min(1).max(12),
});

/** Plano cortesia (parcerias, testes, compensações): assinatura "manual" sem cobrança, com fim definido */
export async function grantCourtesyPlan(formData: FormData) {
  const admin = await requireAdmin();
  const d = courtesySchema.parse({ profileId: formData.get("profileId"), planId: formData.get("planId"), months: formData.get("months") });
  const back = `/admin/usuarios?q=${encodeURIComponent(String(formData.get("q") ?? ""))}`;
  const db = createAdminClient();
  const { data: plan } = await db.from("plans").select("id, audience, price_cents").eq("id", d.planId).single();
  if (!plan) redirect(`${back}&erro=plano`);
  const { data: target } = await db.from("profiles").select("role").eq("id", d.profileId).single();
  const audienceOf: Record<string, string> = { broker: "broker", agency_admin: "broker", owner: "owner", investor: "investor" };
  if (!target || audienceOf[target.role] !== plan.audience) redirect(`${back}&erro=plano`);
  const { data: live } = await db
    .from("subscriptions")
    .select("id")
    .eq("profile_id", d.profileId)
    .eq("audience", plan.audience)
    .in("status", ["trialing", "active", "past_due"])
    .limit(1);
  if (live?.length) redirect(`${back}&erro=assinatura`);
  const end = new Date();
  end.setMonth(end.getMonth() + d.months);
  const { error } = await db.from("subscriptions").insert({
    profile_id: d.profileId,
    plan_id: plan.id,
    audience: plan.audience,
    status: "active",
    provider: "manual",
    current_period_end: end.toISOString(),
    cancel_at_period_end: true,
  });
  if (error) redirect(`${back}&erro=assinatura`);
  await db.from("audit_log").insert({ actor_id: admin.id, action: "courtesy_plan_granted", target_table: "profiles", target_id: d.profileId, details: { plan: plan.id, months: d.months } });
  revalidatePath("/admin", "layout");
  redirect(`${back}&ok=cortesia`);
}

// ---------------------------------------------------------------------
// Planos: oferecer ou não para novas assinaturas (quem já assina continua)
// ---------------------------------------------------------------------
export async function setPlanActive(formData: FormData) {
  const admin = await requireAdmin();
  const id = z.string().min(1).max(40).parse(formData.get("planId"));
  const active = formData.get("active") === "1";
  const db = createAdminClient();
  await db.from("plans").update({ active }).eq("id", id);
  await db.from("audit_log").insert({ actor_id: admin.id, action: active ? "plan_enabled" : "plan_disabled", target_table: "plans", target_id: null, details: { plan: id } });
  revalidatePath("/admin/planos");
  revalidatePath("/planos");
}
