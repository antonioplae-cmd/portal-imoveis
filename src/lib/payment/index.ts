import "server-only";
import { SITE } from "@/config/site";
import { AsaasPaymentProvider } from "./asaas";
import { FakePaymentProvider } from "./fake";
import type { PaymentProvider, ProviderId } from "./types";

/**
 * Provedor em uso, escolhido por PAYMENT_PROVIDER:
 * - "asaas": exige ASAAS_API_KEY;
 * - "fake": pagamento simulado (só fora do modo produção);
 * - sem valor: Asaas se houver chave; senão simulado na versão de teste; senão nenhum.
 */
export function getPaymentProvider(): PaymentProvider | null {
  const chosen = process.env.PAYMENT_PROVIDER;
  const key = process.env.ASAAS_API_KEY;
  if (chosen === "asaas" || (!chosen && key)) return key ? new AsaasPaymentProvider(key) : null;
  if ((chosen === "fake" || !chosen) && SITE.isPreview) return new FakePaymentProvider();
  return null;
}

/** Para cancelar assinaturas antigas, que podem ser de outro provedor */
export function providerById(id: string): PaymentProvider | null {
  if (id === "asaas") {
    const key = process.env.ASAAS_API_KEY;
    return key ? new AsaasPaymentProvider(key) : null;
  }
  if (id === "fake") return new FakePaymentProvider();
  return null;
}

export type { PaymentProvider, ProviderId };
