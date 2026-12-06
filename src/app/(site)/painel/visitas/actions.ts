"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorKey, parseOwnerContact, type VisitStatus } from "@/lib/domain/visits";
import { issueOwnerApproval } from "@/lib/visits/owner-approval";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { containsContactInfo } from "@/lib/domain/text";
import { formatVisitTime } from "@/lib/visits/format";
import { backgroundAvailable } from "@/lib/visits/verifiers";
import { emailOf } from "@/lib/server/users";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";

const back: (key?: string | null) => never = (key) => redirect(key ? `/painel/visitas?erro=${key}` : "/painel/visitas");

async function visitInfo(id: string) {
  const { data } = await createAdminClient().from("visits").select("visitor_id, scheduled_at, listing_id, listings(title)").eq("id", id).single();
  if (!data) return null;
  return { ...data, title: (data.listings as unknown as { title: string } | null)?.title ?? "imóvel" };
}

export async function saveVisitSettings(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/painel/visitas");
  const supabase = await createClient();
  await supabase.from("visit_settings").upsert({
    profile_id: user.id,
    accepts_visits: formData.get("accepts") === "on",
    require_background: backgroundAvailable() && formData.get("background") === "on",
  });
  revalidatePath("/painel/visitas");
  redirect("/painel/visitas?salvo=1");
}

export async function respondVisit(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const accept = formData.get("decision") === "accept";
  const note = String(formData.get("note") ?? "").trim().slice(0, 300);
  if (note && containsContactInfo(note)) back("CONTACT_INFO");
  const supabase = await createClient();
  const { data: next, error } = await supabase.rpc("respond_visit", { p_visit: id, p_accept: accept, p_note: note || null });
  if (error) back(errorKey(error.message) ?? "VISIT_STATE");
  const status = next as VisitStatus;
  const v = await visitInfo(id);
  const to = v ? await emailOf(v.visitor_id) : null;

  if (status === "awaiting_owner") {
    // Corretor aceitou: o proprietário recebe o link (e-mail agora; WhatsApp pelo botão do painel)
    await issueOwnerApproval(id);
    if (to && v) {
      await sendEmail({
        to,
        profileId: v.visitor_id,
        template: "visit_awaiting_owner",
        subject: `Corretor aceitou a visita: ${v.title}`,
        text: `O corretor aceitou a visita de ${formatVisitTime(v.scheduled_at)}. Agora falta o proprietário do imóvel autorizar o horário. Avisamos assim que ele responder.\n\n${SITE.url}/conta/visitas`,
      });
    }
    revalidatePath("/painel/visitas");
    redirect(`/painel/visitas?proprietario=${id}#visita-${id}`);
  }

  if (to && v) {
    const confirmed = status === "confirmed";
    await sendEmail({
      to,
      profileId: v.visitor_id,
      template: confirmed ? "visit_confirmed" : "visit_declined",
      subject: confirmed ? `Visita confirmada: ${v.title}` : `Visita não confirmada: ${v.title}`,
      text: (confirmed
        ? `Sua visita de ${formatVisitTime(v.scheduled_at)} foi confirmada. O endereço está em ${SITE.url}/conta/visitas`
        : `O anunciante não pôde confirmar a visita de ${formatVisitTime(v.scheduled_at)}.`) + (note ? `\n\nRecado do anunciante: ${note}` : ""),
    });
  }
  revalidatePath("/painel/visitas");
}

/** Corretor informa (ou corrige) o contato do proprietário direto no pedido de visita */
export async function saveOwnerContact(formData: FormData): Promise<void> {
  const listingId = z.uuid().parse(formData.get("listingId"));
  const visitId = z.uuid().parse(formData.get("visitId"));
  const owner = parseOwnerContact({ name: formData.get("ownerName"), phone: formData.get("ownerPhone"), email: formData.get("ownerEmail") });
  if (!owner.ok || !owner.value) back("OWNER_CONTACT_INVALID");
  const value = owner.value;
  const supabase = await createClient();
  // RLS: só o anunciante do imóvel altera esta linha
  const { data, error } = await supabase
    .from("listing_private")
    .update({ owner_name: value.name, owner_phone: value.phone, owner_email: value.email })
    .eq("listing_id", listingId)
    .select("listing_id");
  if (error || !data?.length) back("VISIT_NOT_FOUND");
  // Se a visita já está aguardando o proprietário, manda o link de novo para o contato corrigido
  const { data: visit } = await supabase.from("visits").select("status").eq("id", visitId).maybeSingle();
  if (visit?.status === "awaiting_owner") await issueOwnerApproval(visitId);
  revalidatePath("/painel/visitas");
  redirect(`/painel/visitas?contato=1#visita-${visitId}`);
}

/** Gera um link novo para o proprietário (o anterior deixa de valer) e reenvia o e-mail */
export async function resendOwnerLink(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  const { data: visit } = await supabase.from("visits").select("status").eq("id", id).maybeSingle();
  if (visit?.status !== "awaiting_owner") back("VISIT_STATE");
  if (!(await withinRateLimit(`owner-link:${id}`, 86400, 5))) back("OWNER_RESEND_LIMIT");
  await issueOwnerApproval(id);
  revalidatePath("/painel/visitas");
  redirect(`/painel/visitas?proprietario=${id}#visita-${id}`);
}

export async function cancelAdvertiserVisit(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_visit", { p_visit: id, p_note: "Cancelada pelo anunciante." });
  if (error) back(errorKey(error.message) ?? "VISIT_STATE");
  const v = await visitInfo(id);
  const to = v ? await emailOf(v.visitor_id) : null;
  if (to && v) {
    await sendEmail({ to, profileId: v.visitor_id, template: "visit_cancelled", subject: `Visita cancelada: ${v.title}`, text: `O anunciante cancelou a visita de ${formatVisitTime(v.scheduled_at)}.\n\n${SITE.url}/conta/visitas` });
  }
  revalidatePath("/painel/visitas");
}

export async function finishVisit(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_visit", { p_visit: id, p_happened: formData.get("happened") === "1" });
  if (error) back(errorKey(error.message) ?? "VISIT_STATE");
  revalidatePath("/painel/visitas");
}

export async function reportVisitor(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_visitor", { p_visit: id, p_reason: String(formData.get("reason") ?? "") });
  if (error) back(errorKey(error.message) ?? "VISIT_STATE");
  for (const to of (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean)) {
    await sendEmail({ to, template: "admin_visitor_report", subject: "Denúncia de visitante", text: `Conferir em ${SITE.url}/admin/visitantes` });
  }
  redirect("/painel/visitas?denuncia=1");
}

export async function replyReview(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const reply = String(formData.get("reply") ?? "").trim().slice(0, 1000);
  if (reply && containsContactInfo(reply)) redirect("/painel/avaliacoes?erro=CONTACT_INFO");
  const supabase = await createClient();
  const { error } = await supabase.rpc("reply_review", { p_review: id, p_reply: reply });
  if (error) redirect(`/painel/avaliacoes?erro=${errorKey(error.message) ?? "REVIEW_NOT_FOUND"}`);
  revalidatePath("/painel/avaliacoes");
  revalidatePath("/c/[slug]", "page");
}
