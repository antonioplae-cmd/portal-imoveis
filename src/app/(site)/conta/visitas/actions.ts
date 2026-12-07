"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { errorKey, parseLocalDateTime, VISIT_ERRORS, visitTimeError } from "@/lib/domain/visits";
import { containsContactInfo } from "@/lib/domain/text";
import { formatVisitTime } from "@/lib/visits/format";
import { emailOf } from "@/lib/server/users";
import { sendEmail } from "@/lib/email";
import { notifyWhatsApp } from "@/lib/notify/whatsapp";
import { SITE } from "@/config/site";

export type VisitFormState = { error?: string; fields?: { when?: string; note?: string } };

export async function requestVisit(listingId: string, _: VisitFormState, formData: FormData): Promise<VisitFormState> {
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=${encodeURIComponent(`/visitas/agendar/${listingId}`)}`);
  const whenRaw = String(formData.get("when") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  const fields = { when: whenRaw, note };
  const when = parseLocalDateTime(whenRaw);
  if (!when) return { error: "Escolha o dia e o horário.", fields };
  const timeError = visitTimeError(when);
  if (timeError) return { error: timeError, fields };
  if (note && containsContactInfo(note)) return { error: "Não coloque telefone, e-mail ou links na mensagem: o contato acontece pelo portal.", fields };

  const supabase = await createClient();
  const { data: visitId, error } = await supabase.rpc("request_visit", { p_listing: listingId, p_when: when.toISOString(), p_note: note || null });
  if (error) {
    const key = errorKey(error.message);
    if (!key) console.error("[visita]", error);
    return { error: key ? VISIT_ERRORS[key] : "Não foi possível pedir a visita agora. Tente de novo.", fields };
  }

  const db = createAdminClient();
  const { data: listing } = await db.from("listings").select("title, advertiser_id").eq("id", listingId).single();
  const { data: visitor } = await db.from("visitor_verifications").select("full_name").eq("profile_id", user.id).single();
  const to = listing ? await emailOf(listing.advertiser_id) : null;
  if (to && listing) {
    await sendEmail({
      to,
      profileId: listing.advertiser_id,
      template: "visit_requested",
      subject: `Pedido de visita: ${listing.title}`,
      text: `${visitor?.full_name ?? "Um visitante"} (identidade confirmada pelo portal) pediu uma visita para ${formatVisitTime(when.toISOString())}.` +
        (note ? `\n\nMensagem: ${note}` : "") +
        `\n\nConfirme ou recuse em ${SITE.url}/painel/visitas`,
      payload: { visitId },
    });
  }
  if (listing) {
    await notifyWhatsApp(listing.advertiser_id, "visitRequested", [visitor?.full_name ?? "Um visitante", listing.title, formatVisitTime(when.toISOString()), `${SITE.url}/painel/visitas`], { visitId });
  }
  revalidatePath("/conta/visitas");
  redirect("/conta/visitas?pedido=1");
}

export async function cancelMyVisit(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_visit", { p_visit: id, p_note: null });
  if (error) redirect(`/conta/visitas?erro=${errorKey(error.message) ?? "VISIT_STATE"}`);
  const db = createAdminClient();
  const { data: v } = await db.from("visits").select("advertiser_id, scheduled_at, listings(title)").eq("id", id).single();
  const to = v ? await emailOf(v.advertiser_id) : null;
  if (to && v) {
    const title = (v.listings as unknown as { title: string } | null)?.title ?? "imóvel";
    await sendEmail({ to, profileId: v.advertiser_id, template: "visit_cancelled", subject: `Visita cancelada: ${title}`, text: `O visitante cancelou a visita de ${formatVisitTime(v.scheduled_at)}.\n\n${SITE.url}/painel/visitas` });
  }
  revalidatePath("/conta/visitas");
}

// ---------------------------------------------------------------------
// Avaliação do corretor
// ---------------------------------------------------------------------
export type ReviewState = { error?: string; message?: string };

export async function submitReview(brokerId: string, _: ReviewState, formData: FormData): Promise<ReviewState> {
  const rating = Number(formData.get("rating"));
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 1000);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: VISIT_ERRORS.REVIEW_RATING };
  if (comment && containsContactInfo(comment)) return { error: "Não coloque telefone, e-mail ou links na avaliação." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_review", { p_broker: brokerId, p_rating: rating, p_comment: comment || null });
  if (error) {
    const key = errorKey(error.message);
    if (!key) console.error("[avaliação]", error);
    return { error: key ? VISIT_ERRORS[key] : "Não foi possível salvar a avaliação agora." };
  }
  const to = await emailOf(brokerId);
  if (to) {
    await sendEmail({ to, profileId: brokerId, template: "review_received", subject: "Você recebeu uma avaliação", text: `Um visitante avaliou seu atendimento com nota ${rating}. Você pode responder publicamente em ${SITE.url}/painel/avaliacoes` });
  }
  revalidatePath("/conta/visitas");
  revalidatePath("/c/[slug]", "page");
  return { message: "Avaliação publicada. Obrigado!" };
}

export async function reportReview(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const reason = String(formData.get("reason") ?? "").trim();
  const back = String(formData.get("voltar") ?? "/painel/avaliacoes");
  const safe = back.startsWith("/") && !back.startsWith("//") ? back : "/painel/avaliacoes";
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=${encodeURIComponent(safe)}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_review", { p_review: id, p_reason: reason });
  const sep = safe.includes("?") ? "&" : "?";
  redirect(`${safe}${sep}${error ? `erro=${errorKey(error.message) ?? "REVIEW_NOT_FOUND"}` : "denuncia=1"}`);
}
