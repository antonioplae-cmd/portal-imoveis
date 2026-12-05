/** Regras puras de assinatura: troca de plano, início da cobrança e contador do Fundador. */

export type CurrentSubscription = {
  planId: string;
  priceCents: number;
  provider: string;
  status: "trialing" | "active" | "past_due" | "canceled" | "expired";
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
};

export type TargetPlan = { id: string; priceCents: number };

export type PlanChange =
  /** Sem plano pago hoje: começa ao pagar */
  | { kind: "new"; startsAt: Date }
  /** Plano mais caro: começa ao pagar e substitui o atual */
  | { kind: "upgrade"; startsAt: Date }
  /** Plano mais barato: o atual vale até o fim do período; o novo começa depois */
  | { kind: "downgrade"; startsAt: Date }
  /** Fim do Programa Fundador: a cobrança começa quando o benefício acaba */
  | { kind: "after_founder"; startsAt: Date }
  /** Assinatura cancelada que o cliente quer manter: volta a cobrar no fim do período */
  | { kind: "resume"; startsAt: Date }
  /** Já é o plano atual */
  | { kind: "same" };

/** Provedores que cobram de verdade (ou a simulação deles) */
export const BILLED_PROVIDERS = ["asaas", "fake"] as const;

export function isBilled(provider: string): boolean {
  return (BILLED_PROVIDERS as readonly string[]).includes(provider);
}

/**
 * Decide como fica a troca de plano.
 * `founderPriceCents` é o preço do plano dado pelo Programa Fundador (Destaque).
 */
export function planChange(
  current: CurrentSubscription | null,
  target: TargetPlan,
  now: Date,
  founderPriceCents: number,
): PlanChange {
  const live = current && ["trialing", "active", "past_due"].includes(current.status);
  const periodEnd = current?.periodEnd && current.periodEnd > now ? current.periodEnd : null;
  if (!current || !live) return { kind: "new", startsAt: now };

  if (current.provider === "founder") {
    if (periodEnd && target.priceCents <= founderPriceCents) return { kind: "after_founder", startsAt: periodEnd };
    return { kind: "upgrade", startsAt: now };
  }

  // Assinaturas de exemplo/manuais ou com o período já vencido: começa ao pagar
  if (!isBilled(current.provider) || !periodEnd) {
    return { kind: target.priceCents > current.priceCents ? "upgrade" : "new", startsAt: now };
  }

  if (current.planId === target.id) {
    return current.cancelAtPeriodEnd ? { kind: "resume", startsAt: periodEnd } : { kind: "same" };
  }
  if (target.priceCents > current.priceCents) return { kind: "upgrade", startsAt: now };
  return { kind: "downgrade", startsAt: periodEnd };
}

/** Data (AAAA-MM-DD, horário de Brasília) do primeiro vencimento */
export function firstDueDate(startsAt: Date, now: Date): string {
  const d = startsAt > now ? startsAt : now;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Vagas restantes do Programa Fundador */
export function founderRemaining(founders: number, slots: number): number {
  return Math.max(0, slots - founders);
}

/** Quantos anúncios ficariam acima do limite de um plano */
export function excessListings(active: number, limit: number | null): number {
  return limit === null ? 0 : Math.max(0, active - limit);
}

export function formatPlanPrice(cents: number): string {
  if (cents === 0) return "Grátis";
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: cents % 100 ? 2 : 0 });
}

/** Dias de tolerância depois do vencimento (espelha subscription_live_until no banco) */
export const PAYMENT_GRACE_DAYS = 5;

/** Até quando a assinatura dá acesso ao plano (mesma regra do banco) */
export function liveUntil(s: {
  status: string;
  provider: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
}): Date | null {
  if (!["trialing", "active", "past_due"].includes(s.status)) return new Date(0);
  if (!s.currentPeriodEnd) return null; // sem vencimento
  if (isBilled(s.provider) && !s.cancelAtPeriodEnd) return new Date(s.currentPeriodEnd.getTime() + PAYMENT_GRACE_DAYS * 86400_000);
  return s.currentPeriodEnd;
}

export function isLive(s: Parameters<typeof liveUntil>[0], now: Date): boolean {
  const until = liveUntil(s);
  return until === null || until > now;
}
