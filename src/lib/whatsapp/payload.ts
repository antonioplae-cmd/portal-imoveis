/**
 * WhatsApp Business Platform (Cloud API da Meta): montagem das mensagens e leitura do webhook.
 * Sem dependência do servidor, para poder testar sozinho.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** A API recebe o número só com dígitos, com o código do país (5511987654321) */
export function toWaNumber(e164: string): string {
  return e164.replace(/\D/g, "");
}

/** E o webhook devolve no mesmo formato: volta para +5511987654321 */
export function fromWaNumber(wa: string): string {
  return `+${wa.replace(/\D/g, "")}`;
}

type TemplateComponent =
  | { type: "body"; parameters: { type: "text"; text: string }[] }
  | { type: "button"; sub_type: "url"; index: string; parameters: { type: "text"; text: string }[] };

export type TemplateMessage = {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "template";
  template: { name: string; language: { code: string }; components: TemplateComponent[] };
};

export type TextMessage = {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "text";
  text: { body: string; preview_url: boolean };
};

/** Mensagem de modelo aprovado pela Meta. Parâmetros do corpo na ordem {{1}}, {{2}}... */
export function buildTemplateMessage(args: { to: string; name: string; language: string; body: string[]; urlButton?: string }): TemplateMessage {
  const components: TemplateComponent[] = [];
  if (args.body.length) {
    // A Meta recusa parâmetro vazio, com quebra de linha ou com mais de 4 espaços seguidos
    components.push({ type: "body", parameters: args.body.map((t) => ({ type: "text", text: cleanParam(t) })) });
  }
  if (args.urlButton !== undefined) {
    components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: args.urlButton }] });
  }
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: toWaNumber(args.to),
    type: "template",
    template: { name: args.name, language: { code: args.language }, components },
  };
}

/**
 * Modelo de autenticação (código de uso único): o código vai no corpo e no botão "Copiar código".
 * O texto do modelo é fixo da Meta: "*123456* é seu código de verificação."
 */
export function buildOtpMessage(args: { to: string; template: string; language: string; code: string }): TemplateMessage {
  return buildTemplateMessage({ to: args.to, name: args.template, language: args.language, body: [args.code], urlButton: args.code });
}

/** Texto livre: só vale dentro das 24 horas depois de a pessoa escrever para o número */
export function buildTextMessage(to: string, body: string): TextMessage {
  return { messaging_product: "whatsapp", recipient_type: "individual", to: toWaNumber(to), type: "text", text: { body, preview_url: false } };
}

export function cleanParam(text: string, max = 300): string {
  const t = text.replace(/\s*[\r\n\t]+\s*/g, " ").replace(/ {2,}/g, " ").trim();
  const cut = t.length > max ? `${t.slice(0, max - 1)}…` : t;
  return cut || "-";
}

/** Confere o header X-Hub-Signature-256 ("sha256=<hex>"): HMAC-SHA256 do corpo cru com o segredo do app */
export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  let given: Buffer;
  try {
    given = Buffer.from(header.slice(7), "hex");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function signBody(rawBody: string, appSecret: string): string {
  return `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
}

export type DeliveryStatus = "sent" | "delivered" | "read" | "failed";
export type WaStatusUpdate = { messageId: string; status: DeliveryStatus; recipient: string | null; errorCode: number | null; errorTitle: string | null };
export type WaInboundMessage = { id: string; from: string; type: string; text: string | null };

type RawStatus = { id?: string; status?: string; recipient_id?: string; errors?: { code?: number; title?: string; message?: string }[] };
type RawMessage = { id?: string; from?: string; type?: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string } } };
type RawBody = { object?: string; entry?: { changes?: { field?: string; value?: { statuses?: RawStatus[]; messages?: RawMessage[] } }[] }[] };

const STATUSES = new Set<string>(["sent", "delivered", "read", "failed"]);

/** Extrai do webhook os avisos de entrega e as mensagens recebidas. Ignora o que não reconhece. */
export function parseWebhook(body: unknown): { statuses: WaStatusUpdate[]; messages: WaInboundMessage[] } {
  const statuses: WaStatusUpdate[] = [];
  const messages: WaInboundMessage[] = [];
  const b = body as RawBody;
  if (b?.object !== "whatsapp_business_account") return { statuses, messages };
  for (const entry of b.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || !change.value) continue;
      for (const s of change.value.statuses ?? []) {
        if (!s.id || !s.status || !STATUSES.has(s.status)) continue;
        const err = s.errors?.[0];
        statuses.push({
          messageId: s.id,
          status: s.status as DeliveryStatus,
          recipient: s.recipient_id ?? null,
          errorCode: typeof err?.code === "number" ? err.code : null,
          errorTitle: err?.title ?? err?.message ?? null,
        });
      }
      for (const m of change.value.messages ?? []) {
        if (!m.id || !m.from) continue;
        const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? null;
        messages.push({ id: m.id, from: m.from, type: m.type ?? "unknown", text });
      }
    }
  }
  return { statuses, messages };
}

/** Pedido para não receber mais mensagens */
export function isOptOut(text: string | null): boolean {
  if (!text) return false;
  const t = text.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/[.!]+$/, "");
  return ["sair", "parar", "pare", "stop", "cancelar", "descadastrar", "nao quero mais"].includes(t);
}

/** Códigos de erro da Cloud API que viram mensagem para a pessoa */
export function deliveryProblem(code: number | null): string | null {
  if (code == null) return null;
  if (code === 131026) return "Este número não recebe mensagens no WhatsApp. Confira o número.";
  if (code === 131047) return "Fora da janela de 24 horas para mensagens livres.";
  if (code === 130429 || code === 131056) return "Muitas mensagens em pouco tempo. Tente de novo em alguns minutos.";
  if (code === 132000 || code === 132001 || code === 132012) return "Modelo de mensagem não aprovado ou com dados errados.";
  if (code === 190) return "Token de acesso do WhatsApp inválido ou vencido.";
  return "O WhatsApp não entregou a mensagem.";
}

/** Ordem do status: um aviso atrasado ("entregue" depois de "lido") não volta atrás */
export const STATUS_RANK: Record<DeliveryStatus | "accepted", number> = { accepted: 0, sent: 1, delivered: 2, read: 3, failed: 4 };
