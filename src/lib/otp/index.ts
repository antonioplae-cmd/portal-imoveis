import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { hmac, randomCode, safeEqual } from "@/lib/server/hash";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { OTP_RULES } from "@/config/rules";
import { SITE } from "@/config/site";

export type OtpPurpose = "lead" | "profile";

export interface OtpProvider {
  readonly id: string;
  /** Mock: o código aparece na tela (versão de teste) e no log do servidor */
  readonly exposesCode: boolean;
  send(phoneE164: string, code: string): Promise<void>;
}

class MockOtpProvider implements OtpProvider {
  readonly id = "mock";
  readonly exposesCode = true;
  async send(phone: string, code: string) {
    // Em produção o código simulado apareceria na tela e o "celular confirmado" deixaria de valer:
    // sem um provedor real configurado, o envio falha (e o erro aparece nos registros).
    if (!SITE.isPreview) throw new Error("OTP_PROVIDER não configurado: o código simulado não funciona em produção");
    console.info(`[código de verificação simulado] ${phone}: ${code}`);
  }
}

export function getOtpProvider(): OtpProvider {
  switch (process.env.OTP_PROVIDER ?? "mock") {
    // "whatsapp" (API oficial) entra no Passo 2
    default:
      return new MockOtpProvider();
  }
}

export type SendOtpResult =
  | { ok: true; challengeId: string; devCode?: string }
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

  try {
    await provider.send(phoneE164, code);
  } catch (e) {
    console.error(`[otp] falha no envio: ${(e as Error).message}`);
    return { ok: false, error: "send_failed" };
  }
  return { ok: true, challengeId: id, devCode: provider.exposesCode ? code : undefined };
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
