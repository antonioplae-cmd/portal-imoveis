/** Contrato dos provedores de pagamento. Nenhum código fora de src/lib/payment conhece o Asaas. */

export type ProviderId = "asaas" | "fake";

export type ProviderPayment = {
  id: string;
  amountCents: number;
  /** CREDIT_CARD | PIX | BOLETO | UNDEFINED (o cliente escolhe na página de pagamento) */
  billingType: string | null;
  /** AAAA-MM-DD */
  dueDate: string | null;
  paidAt: string | null;
  invoiceUrl: string | null;
};

export type PaymentKind = "created" | "updated" | "paid" | "overdue" | "refunded" | "deleted";

/** Evento do provedor já traduzido para o nosso vocabulário */
export type PaymentEvent =
  | { type: "payment"; kind: PaymentKind; subscriptionRef: string; payment: ProviderPayment }
  | { type: "subscription_ended"; subscriptionRef: string }
  | { type: "ignored"; reason: string };

export type CreateSubscriptionInput = {
  checkoutId: string;
  customer: {
    name: string;
    email: string;
    cpfCnpj: string;
    phone?: string | null;
    /** Cliente já criado no provedor numa compra anterior */
    existingId?: string | null;
  };
  plan: { id: string; name: string; priceCents: number };
  /** AAAA-MM-DD */
  firstDueDate: string;
};

export type CreateSubscriptionResult = {
  customerId: string;
  subscriptionId: string;
  /** Primeira cobrança, se o provedor já a gerou */
  firstPayment: ProviderPayment | null;
};

export interface PaymentProvider {
  readonly id: ProviderId;
  createSubscription(input: CreateSubscriptionInput): Promise<CreateSubscriptionResult>;
  /** Cancela a assinatura no provedor (cobranças futuras deixam de existir). Ignora se já não existir. */
  cancelSubscription(subscriptionId: string): Promise<void>;
}

export class PaymentError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "PaymentError";
  }
}
