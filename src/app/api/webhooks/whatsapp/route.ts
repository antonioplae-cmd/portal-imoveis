import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeEqual } from "@/lib/server/hash";
import { isWhatsAppConfigured, sendWhatsApp, WHATSAPP } from "@/lib/whatsapp/client";
import { buildTextMessage, fromWaNumber, isOptOut, parseWebhook, verifySignature } from "@/lib/whatsapp/payload";
import { WHATSAPP_CONSENT } from "@/config/whatsapp";

/**
 * Webhook do WhatsApp (Meta).
 * GET: a Meta confirma o endereço com hub.verify_token (WHATSAPP_VERIFY_TOKEN) e espera o hub.challenge de volta.
 * POST: avisos de entrega e mensagens recebidas, assinados com X-Hub-Signature-256 (WHATSAPP_APP_SECRET).
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const expected = WHATSAPP.verifyToken();
  if (!expected) return NextResponse.json({ error: "webhook não configurado" }, { status: 503 });
  if (q.get("hub.mode") !== "subscribe" || !safeEqual(q.get("hub.verify_token") ?? "", expected)) {
    return NextResponse.json({ error: "não autorizado" }, { status: 403 });
  }
  return new NextResponse(q.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: Request) {
  const secret = WHATSAPP.appSecret();
  if (!secret) return NextResponse.json({ error: "webhook não configurado" }, { status: 503 });
  // A assinatura vale para o corpo exatamente como chegou: ler como texto antes de interpretar
  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "corpo inválido" }, { status: 400 });
  }

  const { statuses, messages } = parseWebhook(body);
  const db = createAdminClient();
  try {
    for (const s of statuses) {
      const { error } = await db.rpc("whatsapp_delivery_update", {
        p_message_id: s.messageId,
        p_status: s.status,
        p_error_code: s.errorCode,
        p_error: s.errorTitle,
      });
      if (error) throw error;
    }
    let optedOut = 0;
    for (const m of messages) {
      if (!isOptOut(m.text)) continue;
      const phone = fromWaNumber(m.from);
      const { data, error } = await db.rpc("whatsapp_opt_out", { p_phone_e164: phone });
      if (error) throw error;
      optedOut += Number(data ?? 0);
      // A pessoa acabou de escrever: dentro das 24 horas, resposta em texto livre é permitida
      if (isWhatsAppConfigured()) {
        await sendWhatsApp(buildTextMessage(phone, WHATSAPP_CONSENT.optOutReply)).catch((e) => console.error("[whatsapp] resposta ao SAIR", (e as Error).message));
      }
    }
    return NextResponse.json({ received: true, statuses: statuses.length, optedOut });
  } catch (e) {
    console.error("[webhook whatsapp]", e);
    // 500 faz a Meta reenviar mais tarde
    return NextResponse.json({ error: "falha ao processar" }, { status: 500 });
  }
}
