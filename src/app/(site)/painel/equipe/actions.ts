"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdvertiser } from "@/lib/data/advertiser";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { hmac } from "@/lib/server/hash";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";

export type TeamState = { error?: string; message?: string };

const inviteTokenHash = async (token: string) => hmac(token, "agency-invite");

/** Imobiliária de que o usuário é o responsável */
async function ownedAgency() {
  const adv = await requireAdvertiser();
  const agencyId = adv.broker?.agency_id;
  if (!agencyId) throw new Error("Você não faz parte de uma imobiliária");
  const db = createAdminClient();
  const { data: agency } = await db.from("agencies").select("id, name, owner_profile_id").eq("id", agencyId).single();
  if (!agency || agency.owner_profile_id !== adv.user.id) throw new Error("Só o responsável pela imobiliária pode fazer isso");
  return { adv, agency, db };
}

export async function inviteBroker(_prev: TeamState, formData: FormData): Promise<TeamState> {
  const email = z.email("E-mail inválido").safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: "E-mail inválido" };
  const { adv, agency, db } = await ownedAgency();
  if (email.data === adv.user.email?.toLowerCase()) return { error: "Você já faz parte da imobiliária." };

  const [{ data: seats }, { count: members }, { count: open }] = await Promise.all([
    db.rpc("agency_seats", { p_agency: agency.id }),
    db.from("brokers").select("profile_id", { count: "exact", head: true }).eq("agency_id", agency.id),
    db.from("agency_invites").select("id", { count: "exact", head: true }).eq("agency_id", agency.id).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()),
  ]);
  if (seats === null) return { error: "Assine o plano Imobiliária para convidar corretores." };
  if ((members ?? 0) + (open ?? 0) >= (seats as number)) {
    return { error: `O plano permite ${seats} corretores, contando os convites em aberto. Cancele um convite ou remova alguém da equipe.` };
  }

  const token = randomBytes(24).toString("base64url");
  // Convite antigo para o mesmo e-mail é substituído
  await db.from("agency_invites").update({ revoked_at: new Date().toISOString() }).eq("agency_id", agency.id).ilike("email", email.data).is("accepted_at", null).is("revoked_at", null);
  const { error } = await db.from("agency_invites").insert({
    agency_id: agency.id,
    email: email.data,
    token_hash: await inviteTokenHash(token),
    invited_by: adv.user.id,
  });
  if (error) {
    console.error(error);
    return { error: "Não foi possível criar o convite. Tente de novo." };
  }
  await sendEmail({
    to: email.data,
    template: "agency_invite",
    subject: `Convite para a equipe da ${agency.name}`,
    text:
      `${adv.displayName} convidou você para a equipe da ${agency.name} no ${SITE.name}.\n\n` +
      `Para aceitar, entre (ou crie a conta de corretor) com este e-mail e abra: ${SITE.url}/convite/${token}\n\nO convite vale por 14 dias.`,
  });
  revalidatePath("/painel/equipe");
  return { message: `Convite enviado para ${email.data}.` };
}

export async function revokeInvite(formData: FormData) {
  const id = z.uuid().parse(formData.get("inviteId"));
  const { agency, db } = await ownedAgency();
  await db.from("agency_invites").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("agency_id", agency.id);
  revalidatePath("/painel/equipe");
}

export async function removeMember(formData: FormData) {
  const profileId = z.uuid().parse(formData.get("profileId"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("agency_remove_member", { p_profile: profileId });
  if (error || !(data as { ok: boolean }).ok) throw new Error("Não foi possível remover o corretor");
  revalidatePath("/painel", "layout");
}

export async function setLeadDistribution(formData: FormData) {
  const mode = z.enum(["listing_owner", "round_robin"]).parse(formData.get("mode"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_lead_distribution", { p_mode: mode });
  if (error || !(data as { ok: boolean }).ok) throw new Error("Só o responsável pela imobiliária pode mudar a distribuição");
  revalidatePath("/painel/equipe");
}

export async function acceptInvite(formData: FormData) {
  const token = z.string().min(10).max(100).parse(formData.get("token"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_agency_invite", { p_token_hash: await inviteTokenHash(token) });
  const r = (error ? { ok: false, error: "unknown" } : data) as { ok: boolean; error?: string };
  revalidatePath("/painel", "layout");
  redirect(r.ok ? "/painel/equipe?convite=aceito" : `/convite/${encodeURIComponent(token)}?erro=${r.error ?? "unknown"}`);
}
