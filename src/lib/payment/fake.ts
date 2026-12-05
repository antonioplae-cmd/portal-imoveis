import "server-only";
import { randomUUID } from "node:crypto";
import type { CreateSubscriptionInput, CreateSubscriptionResult, PaymentProvider } from "./types";

/**
 * Pagamento simulado: usado nos testes e na versão de teste do site enquanto o Asaas
 * não está configurado. A "página de pagamento" é /assinar/simulado/[id], que dispara
 * o mesmo processamento do webhook real. Nada é cobrado.
 */
export class FakePaymentProvider implements PaymentProvider {
  readonly id = "fake" as const;

  async createSubscription(input: CreateSubscriptionInput): Promise<CreateSubscriptionResult> {
    const paymentId = `fake_pay_${randomUUID()}`;
    return {
      customerId: input.customer.existingId ?? `fake_cus_${randomUUID()}`,
      subscriptionId: `fake_sub_${randomUUID()}`,
      firstPayment: {
        id: paymentId,
        amountCents: input.plan.priceCents,
        billingType: "UNDEFINED",
        dueDate: input.firstDueDate,
        paidAt: null,
        invoiceUrl: `/assinar/simulado/${paymentId}`,
      },
    };
  }

  async cancelSubscription(): Promise<void> {}
}
