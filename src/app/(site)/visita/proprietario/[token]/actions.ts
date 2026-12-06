"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { containsContactInfo } from "@/lib/domain/text";
import { OWNER_LINK_ERRORS } from "@/lib/domain/visits";
import { findOwnerRequest, ownerTokenHash, plausibleToken } from "@/lib/visits/owner-approval";
import { formatVisitTime } from "@/lib/visits/format";
import { requestIpHash } from "@/lib/server/request";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { emailOf } from "@/lib/server/users";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";

/** Resposta do proprietário pelo link (sem conta). O código do link é a autorização. */
export async function decideAsOwner(token: string, formData: FormData): Promise<void> {
  const page = `/visita/proprietario/${token}`;
  if (!plausibleToken(token)) redirect(`${page}?erro=OWNER_LINK_INVALID`);
  if (!(await withinRateLimit(`owner-decide:${await requestIpHash()}`, 600, 20))) redirect(`${page}?erro=OWNER_LINK_LIMIT`);
  const approve = formData.get("decision") === "approve";
  let note = String(formData.get("note") ?? "").trim().slice(0, 300);
  if (note && containsContactInfo(note)) note = ""; // o recado vai ao visitante: sem telefone ou links

  const { data, error } = await createAdminClient().rpc("owner_decide_visit", { p_token_hash: ownerTokenHash(token), p_approve: approve, p_note: note || null });
  if (error) {
    const key = Object.keys(OWNER_LINK_ERRORS).find((k) => error.message.includes(k)) ?? "OWNER_LINK_INVALID";
    redirect(`${page}?erro=${key}`);
  }
  const visitId = (data as { decided_visit: string }[] | null)?.[0]?.decided_visit;
  const req = await findOwnerRequest(token);
  if (visitId && req) {
    const { data: v } = await createAdminClient().from("visits").select("visitor_id, advertiser_id").eq("id", visitId).single();
    const when = formatVisitTime(req.scheduledAt);
    const [visitorEmail, brokerEmail] = v ? await Promise.all([emailOf(v.visitor_id), emailOf(v.advertiser_id)]) : [null, null];
    if (visitorEmail && v) {
      await sendEmail({
        to: visitorEmail,
        profileId: v.visitor_id,
        template: approve ? "visit_confirmed" : "visit_declined",
        subject: approve ? `Visita confirmada: ${req.listingTitle}` : `Visita não autorizada: ${req.listingTitle}`,
        text: approve
          ? `O proprietário autorizou a visita de ${when}. O endereço está em ${SITE.url}/conta/visitas`
          : `O proprietário não autorizou a visita de ${when}.${note ? `\n\nRecado: ${note}` : ""}\n\nVocê pode pedir outro horário no anúncio.`,
      });
    }
    if (brokerEmail && v) {
      await sendEmail({
        to: brokerEmail,
        profileId: v.advertiser_id,
        template: approve ? "visit_owner_approved" : "visit_owner_declined",
        subject: approve ? `Proprietário aprovou a visita de ${when}` : `Proprietário recusou a visita de ${when}`,
        text: `${req.ownerName} ${approve ? "aprovou" : "recusou"} a visita a "${req.listingTitle}" (${when}).${note ? `\n\nRecado: ${note}` : ""}\n\n${SITE.url}/painel/visitas`,
      });
    }
  }
  redirect(`${page}?resposta=${approve ? "aprovada" : "recusada"}`);
}
