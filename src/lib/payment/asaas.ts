import "server-only";
import { PaymentError, type CreateSubscriptionInput, type CreateSubscriptionResult, type PaymentProvider, type ProviderPayment } from "./types";

type AsaasPaymentRow = { id: string; value: number; dueDate: string; billingType: string; invoiceUrl: string; status: string };

/**
 * Asaas (sandbox em https://sandbox.asaas.com/api/v3). O cliente paga na página de cobrança
 * do próprio Asaas (cartão, Pix ou boleto): nenhum dado de cartão passa por este servidor.
 */
export class AsaasPaymentProvider implements PaymentProvider {
  readonly id = "asaas" as const;

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = process.env.ASAAS_API_URL ?? "https://sandbox.asaas.com/api/v3",
  ) {}

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        access_token: this.apiKey,
        "Content-Type": "application/json",
        "User-Agent": "portal-imoveis",
        ...init.headers,
      },
    });
    const body = (await res.json().catch(() => null)) as { errors?: { description?: string }[] } | null;
    if (!res.ok) {
      throw new PaymentError(body?.errors?.[0]?.description ?? `Asaas respondeu ${res.status}`, res.status);
    }
    return body as T;
  }

  async createSubscription(input: CreateSubscriptionInput): Promise<CreateSubscriptionResult> {
    let customerId = input.customer.existingId ?? null;
    if (!customerId) {
      const customer = await this.call<{ id: string }>("/customers", {
        method: "POST",
        body: JSON.stringify({
          name: input.customer.name,
          cpfCnpj: input.customer.cpfCnpj,
          email: input.customer.email,
          mobilePhone: input.customer.phone?.replace(/^\+55/, "") ?? undefined,
          externalReference: input.checkoutId,
        }),
      });
      customerId = customer.id;
    }

    const sub = await this.call<{ id: string }>("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        customer: customerId,
        billingType: "UNDEFINED",
        value: input.plan.priceCents / 100,
        nextDueDate: input.firstDueDate,
        cycle: "MONTHLY",
        description: `Plano ${input.plan.name}`,
        externalReference: input.checkoutId,
      }),
    });

    let firstPayment: ProviderPayment | null = null;
    try {
      const list = await this.call<{ data: AsaasPaymentRow[] }>(`/subscriptions/${sub.id}/payments`);
      const p = list.data?.[0];
      if (p) {
        firstPayment = {
          id: p.id,
          amountCents: Math.round(p.value * 100),
          billingType: p.billingType,
          dueDate: p.dueDate,
          paidAt: null,
          invoiceUrl: p.invoiceUrl,
        };
      }
    } catch (e) {
      // A cobrança também chega pelo webhook PAYMENT_CREATED
      console.warn("[asaas] não foi possível ler a primeira cobrança", e);
    }
    return { customerId, subscriptionId: sub.id, firstPayment };
  }

  async cancelSubscription(subscriptionId: string): Promise<void> {
    try {
      await this.call(`/subscriptions/${subscriptionId}`, { method: "DELETE" });
    } catch (e) {
      if (e instanceof PaymentError && e.status === 404) return;
      throw e;
    }
  }
}
