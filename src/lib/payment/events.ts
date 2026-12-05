import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";
import { providerById } from "./index";
import type { PaymentEvent } from "./types";

type DbResult = {
  result: string;
  subscription_id?: string;
  starts_at?: string;
  cancel?: { provider: string; id: string }[];
};

export type ProcessOutcome = { duplicate: boolean; result: string };

/** Cancela no provedor as assinaturas substituídas. Falha aqui não desfaz a ativação. */
export async function cancelAtProviders(list: { provider: string; id: string }[] | undefined) {
  for (const item of list ?? []) {
    try {
      await providerById(item.provider)?.cancelSubscription(item.id);
    } catch (e) {
      console.error(`[pagamento] não foi possível cancelar ${item.provider}:${item.id}`, e);
    }
  }
}

async function notifyActivation(subscriptionRef: string, provider: string, result: string) {
  if (result !== "activated" && result !== "past_due") return;
  const db = createAdminClient();
  const { data: c } = await db
    .from("checkouts")
    .select("profile_id, plans(name)")
    .eq("provider", provider)
    .eq("provider_subscription_id", subscriptionRef)
    .single();
  if (!c) return;
  const { data: user } = await db.auth.admin.getUserById(c.profile_id);
  const to = user.user?.email;
  if (!to) return;
  const planName = (c.plans as unknown as { name: string } | null)?.name ?? "";
  if (result === "activated") {
    await sendEmail({
      to,
      profileId: c.profile_id,
      template: "subscription_activated",
      subject: `Plano ${planName} ativado`,
      text: `Recebemos o pagamento e o plano ${planName} já está valendo.\n\nVeja os detalhes em ${SITE.url}/painel/assinatura`,
    });
  } else {
    await sendEmail({
      to,
      profileId: c.profile_id,
      template: "subscription_past_due",
      subject: "Pagamento da assinatura em atraso",
      text: `Não identificamos o pagamento do plano ${planName}. Seu plano continua por mais alguns dias; pague pela página de cobrança para não perder os benefícios.\n\n${SITE.url}/painel/assinatura`,
    });
  }
}

/**
 * Processa um evento de pagamento uma única vez (webhook_events tem chave única
 * por provedor + id do evento). Reenvios do mesmo evento são ignorados.
 */
export async function processPaymentEvent(input: {
  provider: string;
  eventId: string;
  type: string;
  payload: unknown;
  event: PaymentEvent;
}): Promise<ProcessOutcome> {
  const db = createAdminClient();
  const { data: inserted, error: insertError } = await db
    .from("webhook_events")
    .upsert(
      { provider: input.provider, provider_event_id: input.eventId, type: input.type, payload: input.payload },
      { onConflict: "provider,provider_event_id", ignoreDuplicates: true },
    )
    .select("id");
  if (insertError) throw insertError;

  let rowId = inserted?.[0]?.id as string | undefined;
  if (!rowId) {
    const { data: existing } = await db
      .from("webhook_events")
      .select("id, processed_at")
      .eq("provider", input.provider)
      .eq("provider_event_id", input.eventId)
      .single();
    if (existing?.processed_at) return { duplicate: true, result: "duplicate" };
    rowId = existing?.id; // falhou antes: tenta de novo
  }

  try {
    const e = input.event;
    let res: DbResult;
    if (e.type === "payment") {
      const { data, error } = await db.rpc("record_payment", {
        p_provider: input.provider,
        p_subscription_ref: e.subscriptionRef,
        p_payment_id: e.payment.id,
        p_kind: e.kind,
        p_amount_cents: e.payment.amountCents,
        p_billing_type: e.payment.billingType,
        p_due_date: e.payment.dueDate,
        p_paid_at: e.payment.paidAt,
        p_invoice_url: e.payment.invoiceUrl,
      });
      if (error) throw error;
      res = data as DbResult;
      await cancelAtProviders(res.cancel);
      await notifyActivation(e.subscriptionRef, input.provider, res.result);
    } else if (e.type === "subscription_ended") {
      const { data, error } = await db.rpc("provider_subscription_ended", {
        p_provider: input.provider,
        p_subscription_ref: e.subscriptionRef,
      });
      if (error) throw error;
      res = data as DbResult;
    } else {
      res = { result: `ignored: ${e.reason}` };
    }
    await db.from("webhook_events").update({ processed_at: new Date().toISOString(), error: null }).eq("id", rowId!);
    return { duplicate: false, result: res.result };
  } catch (err) {
    const message = err instanceof Error ? err.message : JSON.stringify(err);
    await db.from("webhook_events").update({ error: message.slice(0, 1000) }).eq("id", rowId!);
    throw err;
  }
}
