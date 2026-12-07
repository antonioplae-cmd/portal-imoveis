import "server-only";
import { randomUUID } from "node:crypto";
import { SITE } from "@/config/site";
import type { TemplateMessage, TextMessage } from "./payload";

/**
 * Cliente da Cloud API do WhatsApp (Meta). Configuração por variáveis de ambiente (docs/WHATSAPP.md).
 * Sem configuração, na versão de teste a mensagem é simulada (vai para o log do servidor);
 * em produção o envio falha.
 */
export const WHATSAPP = {
  apiUrl: () => (process.env.WHATSAPP_API_URL ?? "https://graph.facebook.com").replace(/\/$/, ""),
  apiVersion: () => process.env.WHATSAPP_API_VERSION ?? "v26.0",
  phoneNumberId: () => process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
  accessToken: () => process.env.WHATSAPP_ACCESS_TOKEN ?? "",
  language: () => process.env.WHATSAPP_LANGUAGE ?? "pt_BR",
  otpTemplate: () => process.env.WHATSAPP_OTP_TEMPLATE ?? "codigo_verificacao",
  appSecret: () => process.env.WHATSAPP_APP_SECRET ?? "",
  verifyToken: () => process.env.WHATSAPP_VERIFY_TOKEN ?? "",
};

export function isWhatsAppConfigured(): boolean {
  return Boolean(WHATSAPP.phoneNumberId() && WHATSAPP.accessToken());
}

/** Mensagens simuladas: sem configuração, só na versão de teste */
export function isWhatsAppSimulated(): boolean {
  return !isWhatsAppConfigured() && SITE.isPreview;
}

export class WhatsAppApiError extends Error {
  constructor(
    readonly code: number | null,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "WhatsAppApiError";
  }
}

type ApiResponse = { messages?: { id?: string }[]; error?: { code?: number; message?: string; error_data?: { details?: string } } };

/** Envia e devolve o id da mensagem (wamid), usado para casar os avisos de entrega do webhook */
export async function sendWhatsApp(message: TemplateMessage | TextMessage): Promise<string> {
  if (!isWhatsAppConfigured()) {
    if (!SITE.isPreview) throw new WhatsAppApiError(null, "WhatsApp não configurado (WHATSAPP_PHONE_NUMBER_ID e WHATSAPP_ACCESS_TOKEN)", 0);
    const what = message.type === "template" ? `modelo ${message.template.name} ${JSON.stringify(message.template.components.map((c) => c.parameters.map((p) => p.text)))}` : message.text.body;
    console.info(`[whatsapp simulado] para +${message.to}: ${what}`);
    return `simulado.${randomUUID()}`;
  }
  const url = `${WHATSAPP.apiUrl()}/${WHATSAPP.apiVersion()}/${WHATSAPP.phoneNumberId()}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${WHATSAPP.accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(message),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  let data: ApiResponse = {};
  try {
    data = (await res.json()) as ApiResponse;
  } catch {
    // corpo vazio ou não JSON
  }
  const id = data.messages?.[0]?.id;
  if (!res.ok || !id) {
    const e = data.error;
    throw new WhatsAppApiError(e?.code ?? null, `${e?.message ?? `WhatsApp respondeu ${res.status}`}${e?.error_data?.details ? `: ${e.error_data.details}` : ""}`, res.status);
  }
  return id;
}
