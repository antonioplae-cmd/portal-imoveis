import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { hmac, randomCode, safeEqual } from "@/lib/server/hash";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { OTP_RULES } from "@/config/rules";
import { SITE } from "@/config/site";
import { sendWhatsApp, WHATSAPP } from "@/lib/whatsapp/client";
import { buildOtpMessage, deliveryProblem, STATUS_RANK, type DeliveryStatus } from "@/lib/whatsapp/payload";

export type OtpPurpose = "lead" | "profile";

export interface OtpProvider {
  readonly id: "mock" | "whatsapp";
  /** Mock: o código aparece na tela (versão de teste) e no log do servidor */
  readonly exposesCode: boolean;
  /** Devolve o id da mensagem no provedor, para acompanhar a entrega */
  send(phoneE164: string, code: string): Promise<string | null>;
}

class MockOtpProvider implements OtpProvider {
  readonly id = "mock";
  readonly exposesCode = true;
  async send(phone: string, code: string) {
    // Em produção o código simulado apareceria na tela e o "celular confirmado" deixaria de valer:
    // sem um provedor real configurado, o envio falha (e o erro aparece nos registros).
    if (!SITE.isPreview) throw new Error("OTP_PROVIDER não configurado: o código simulado não funciona em produção");
    console.info(`[código de verificação simulado] ${phone}: ${code}`);
    return null;
  }
}

/** WhatsApp oficial (Cloud API da Meta), com o modelo de autenticação aprovado (docs/WHATSAPP.md) */
export class WhatsAppOtpProvider implements OtpProvider {
  readonly id = "whatsapp";
  readonly exposesCode = false;
  async send(phone: string, code: string) {
    return sendWhatsApp(buildOtpMessage({ to: phone, template: WHATSAPP.otpTemplate(), language: WHATSAPP.language(), code }));
  }
}

export function getOtpProvider(): OtpProvider {
  switch (process.env.OTP_PROVIDER ?? "mock") {
    case "whatsapp":
      return new WhatsAppOtpProvider();
    default:
      return new MockOtpProvider();
  }
}

export type SendOtpResult =
  | { ok: true; challengeId: string; devCode?: string; channel: OtpProvider["id"] }
  | { ok: false; error: "rate_limited" | "send_failed" };

export async function sendOtp(phoneE164: string, purpose: OtpPurpose, ipHash: string): Promise<SendOtpResult> {
  const okPhone = await withinRateLimit(`otp:phone:${phoneE164}`, 3600, OTP_RULES.maxSendsPerPhonePerHour);
  const okIp = await withinRateLimit(`otp:ip:${ipHash}`, 3600, OTP_RULES.maxSendsPerIpPerHour);
  if (!okPhone || !okIp) return { ok: false, error: "rate_limited" };

  const provider = getOtpProvider();
  const id = randomUUID();
  const code = randomCode(OTP_RULES.codeLength);
  const { error } = await createAdminClient().from("otp_challenges").insert({
    id,
    phone_e164: phoneE164,
    code_hash: hmac(`${id}:${code}`, "otp"),
    purpose,
    expires_at: new Date(Date.now() + OTP_RULES.ttlMinutes * 60_000).toISOString(),
    ip_hash: ipHash,
  });
  if (error) throw error;

  let messageId: string | null;
  try {
    messageId = await provider.send(phoneE164, code);
  } catch (e) {
    console.error(`[otp] falha no envio: ${(e as Error).message}`);
    await createAdminClient().from("otp_challenges").update({ provider: provider.id, delivery_status: "failed", delivery_error: (e as Error).message.slice(0, 300) }).eq("id", id);
    return { ok: false, error: "send_failed" };
  }
  await createAdminClient().from("otp_challenges").update({ provider: provider.id, provider_message_id: messageId, delivery_status: messageId ? "accepted" : null }).eq("id", id);
  return { ok: true, challengeId: id, devCode: provider.exposesCode ? code : undefined, channel: provider.id };
}

export type VerifyOtpResult =
  | { ok: true }
  | { ok: false; error: "invalid" | "expired" | "too_many_attempts"; attemptsLeft?: number };

export async function verifyOtp(challengeId: string, phoneE164: string, purpose: OtpPurpose, code: string): Promise<VerifyOtpResult> {
  const db = createAdminClient();
  const { data: ch } = await db
    .from("otp_challenges")
    .select("id, phone_e164, purpose, code_hash, attempts, expires_at, verified_at")
    .eq("id", challengeId)
    .maybeSingle();
  if (!ch || ch.phone_e164 !== phoneE164 || ch.purpose !== purpose || ch.verified_at) return { ok: false, error: "invalid" };
  if (new Date(ch.expires_at) < new Date()) return { ok: false, error: "expired" };
  if (ch.attempts >= OTP_RULES.maxAttempts) return { ok: false, error: "too_many_attempts" };

  const matches = safeEqual(ch.code_hash, hmac(`${ch.id}:${code.replace(/\D/g, "")}`, "otp"));
  if (!matches) {
    const attempts = ch.attempts + 1;
    await db.from("otp_challenges").update({ attempts }).eq("id", ch.id);
    return attempts >= OTP_RULES.maxAttempts
      ? { ok: false, error: "too_many_attempts" }
      : { ok: false, error: "invalid", attemptsLeft: OTP_RULES.maxAttempts - attempts };
  }
  // Consome o código (uma vez só)
  const { data: updated } = await db
    .from("otp_challenges")
    .update({ verified_at: new Date().toISOString() })
    .eq("id", ch.id)
    .is("verified_at", null)
    .select("id");
  return updated?.length ? { ok: true } : { ok: false, error: "invalid" };
}

export const OTP_ERROR_MESSAGE: Record<string, string> = {
  rate_limited: "Muitos códigos pedidos em pouco tempo. Tente de novo daqui a uma hora.",
  send_failed: "Não conseguimos enviar o código agora. Tente de novo em instantes.",
  invalid: "Código incorreto.",
  expired: "O código expirou. Peça um novo.",
  too_many_attempts: "Tentativas esgotadas. Peça um novo código.",
};

export type OtpDelivery = { status: DeliveryStatus | "accepted" | "unknown"; problem: string | null };

/** Situação da entrega do código (atualizada pelo webhook do WhatsApp). Não revela o código nem o número. */
export async function otpDelivery(challengeId: string): Promise<OtpDelivery> {
  const { data } = await createAdminClient()
    .from("otp_challenges")
    .select("delivery_status, delivery_error_code, created_at")
    .eq("id", challengeId)
    .maybeSingle();
  if (!data || !data.delivery_status || Date.now() - new Date(data.created_at).getTime() > OTP_RULES.ttlMinutes * 60_000) return { status: "unknown", problem: null };
  const status = (data.delivery_status in STATUS_RANK ? data.delivery_status : "unknown") as OtpDelivery["status"];
  return { status, problem: status === "failed" ? deliveryProblem(data.delivery_error_code ?? -1) : null };
}
