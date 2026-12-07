import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { WHATSAPP_CONSENT, WHATSAPP_TEMPLATES, type WhatsAppTemplateKey } from "@/config/whatsapp";
import { isWhatsAppConfigured, isWhatsAppSimulated, sendWhatsApp, WHATSAPP, WhatsAppApiError } from "@/lib/whatsapp/client";
import { buildTemplateMessage } from "@/lib/whatsapp/payload";

/** Os avisos pelo WhatsApp funcionam aqui? (configurados, ou simulados na versão de teste) */
export function whatsAppAlertsAvailable(): boolean {
  return isWhatsAppConfigured() || isWhatsAppSimulated();
}

/** Número para onde a pessoa autorizou os avisos: só vale se for o celular confirmado atual */
export async function whatsAppAlertsPhone(profileId: string): Promise<string | null> {
  const db = createAdminClient();
  const [{ data: profile }, { data: consent }] = await Promise.all([
    db.from("profiles").select("phone, phone_verified_at, suspended_at").eq("id", profileId).maybeSingle(),
    db
      .from("consents")
      .select("subject_phone_e164")
      .eq("profile_id", profileId)
      .eq("purpose", WHATSAPP_CONSENT.purpose)
      .is("revoked_at", null)
      .order("granted_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!profile?.phone || !profile.phone_verified_at || profile.suspended_at || !consent) return null;
  return consent.subject_phone_e164 === profile.phone ? profile.phone : null;
}

/**
 * Aviso pelo WhatsApp, além do e-mail, para quem autorizou. Nunca derruba a ação de quem disparou:
 * falha vira registro em notifications_log.
 */
export async function notifyWhatsApp(profileId: string, key: WhatsAppTemplateKey, params: string[], payload: Record<string, unknown> = {}): Promise<boolean> {
  if (!whatsAppAlertsAvailable()) return false;
  const phone = await whatsAppAlertsPhone(profileId);
  if (!phone) return false;
  const template = WHATSAPP_TEMPLATES[key];
  let messageId: string | null = null;
  let error: string | null = null;
  let errorCode: number | null = null;
  try {
    messageId = await sendWhatsApp(buildTemplateMessage({ to: phone, name: template.name, language: WHATSAPP.language(), body: params }));
  } catch (e) {
    error = (e as Error).message.slice(0, 300);
    errorCode = e instanceof WhatsAppApiError ? e.code : null;
    console.error(`[whatsapp] falha no aviso ${template.name}: ${error}`);
  }
  await createAdminClient().from("notifications_log").insert({
    profile_id: profileId,
    channel: "whatsapp",
    template: template.name,
    recipient: phone,
    payload: { ...payload, simulated: messageId?.startsWith("simulado.") ?? false },
    error,
    provider_message_id: messageId,
    delivery_status: messageId ? "accepted" : "failed",
    delivery_error_code: errorCode,
  });
  return messageId !== null;
}
