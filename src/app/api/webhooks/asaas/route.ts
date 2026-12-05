import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/server/hash";
import { normalizeAsaasEvent, type AsaasWebhookBody } from "@/lib/payment/asaas-events";
import { processPaymentEvent } from "@/lib/payment/events";

/**
 * Webhook do Asaas. O Asaas não assina as mensagens: ele envia, no header
 * `asaas-access-token`, o token escolhido ao cadastrar o webhook (ASAAS_WEBHOOK_TOKEN).
 */
export async function POST(request: Request) {
  const expected = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!expected) return NextResponse.json({ error: "webhook não configurado" }, { status: 503 });
  const token = request.headers.get("asaas-access-token") ?? "";
  if (!safeEqual(token, expected)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });

  let body: AsaasWebhookBody;
  try {
    body = (await request.json()) as AsaasWebhookBody;
  } catch {
    return NextResponse.json({ error: "corpo inválido" }, { status: 400 });
  }
  if (!body.id || !body.event) return NextResponse.json({ error: "evento sem id" }, { status: 400 });

  try {
    const outcome = await processPaymentEvent({
      provider: "asaas",
      eventId: body.id,
      type: body.event,
      payload: body,
      event: normalizeAsaasEvent(body),
    });
    return NextResponse.json({ received: true, ...outcome });
  } catch (e) {
    console.error("[webhook asaas]", e);
    // 500 faz o Asaas reenviar o evento mais tarde
    return NextResponse.json({ error: "falha ao processar" }, { status: 500 });
  }
}
