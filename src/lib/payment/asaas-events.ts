/**
 * Tradução dos webhooks do Asaas para PaymentEvent (função pura, testada em tests/unit).
 * Documentação: https://docs.asaas.com/docs/payment-events
 */
import type { PaymentEvent, PaymentKind, ProviderPayment } from "./types";

type AsaasPayment = {
  id?: string;
  subscription?: string | null;
  value?: number;
  billingType?: string | null;
  dueDate?: string | null;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  confirmedDate?: string | null;
  invoiceUrl?: string | null;
};

export type AsaasWebhookBody = {
  id?: string;
  event?: string;
  dateCreated?: string;
  payment?: AsaasPayment;
  subscription?: { id?: string };
};

const PAYMENT_EVENTS: Record<string, PaymentKind> = {
  PAYMENT_CREATED: "created",
  PAYMENT_UPDATED: "updated",
  PAYMENT_CONFIRMED: "paid",
  PAYMENT_RECEIVED: "paid",
  PAYMENT_OVERDUE: "overdue",
  PAYMENT_REFUNDED: "refunded",
  PAYMENT_PARTIALLY_REFUNDED: "refunded",
  PAYMENT_CHARGEBACK_REQUESTED: "refunded",
  PAYMENT_RECEIVED_IN_CASH_UNDONE: "refunded",
  PAYMENT_DELETED: "deleted",
};

const SUBSCRIPTION_ENDED = new Set(["SUBSCRIPTION_DELETED", "SUBSCRIPTION_INACTIVATED"]);

function toPayment(p: AsaasPayment): ProviderPayment {
  const paid = p.clientPaymentDate ?? p.paymentDate ?? p.confirmedDate ?? null;
  return {
    id: String(p.id),
    amountCents: typeof p.value === "number" ? Math.round(p.value * 100) : 0,
    billingType: p.billingType ?? null,
    dueDate: p.dueDate ?? null,
    paidAt: paid ? new Date(`${paid}T12:00:00-03:00`).toISOString() : null,
    invoiceUrl: p.invoiceUrl ?? null,
  };
}

export function normalizeAsaasEvent(body: AsaasWebhookBody): PaymentEvent {
  const event = body.event ?? "";
  const kind = PAYMENT_EVENTS[event];
  if (kind) {
    const p = body.payment;
    if (!p?.id) return { type: "ignored", reason: "evento sem cobrança" };
    if (!p.subscription) return { type: "ignored", reason: "cobrança avulsa (não é de assinatura)" };
    return { type: "payment", kind, subscriptionRef: p.subscription, payment: toPayment(p) };
  }
  if (SUBSCRIPTION_ENDED.has(event)) {
    const id = body.subscription?.id;
    return id ? { type: "subscription_ended", subscriptionRef: id } : { type: "ignored", reason: "evento sem assinatura" };
  }
  return { type: "ignored", reason: `evento ${event || "desconhecido"} não é usado` };
}
