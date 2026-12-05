import { describe, expect, it } from "vitest";
import { excessListings, firstDueDate, founderRemaining, isLive, planChange, type CurrentSubscription } from "@/lib/domain/plans";
import { normalizeAsaasEvent } from "@/lib/payment/asaas-events";
import { isValidCnpj, isValidCpfCnpj } from "@/lib/domain/cpf";
import { PLANS, planById, plansFor } from "@/config/plans";
import { RULES } from "@/config/rules";

const now = new Date("2026-12-05T15:00:00Z");
const in10 = new Date("2026-12-15T15:00:00Z");
const sub = (over: Partial<CurrentSubscription>): CurrentSubscription => ({
  planId: "essencial", priceCents: 9900, provider: "asaas", status: "active", periodEnd: in10, cancelAtPeriodEnd: false, ...over,
});
const destaque = { id: "destaque", priceCents: 24900 };
const essencial = { id: "essencial", priceCents: 9900 };
const topo = { id: "topo", priceCents: 49900 };

describe("troca de plano", () => {
  it("sem assinatura: começa ao pagar", () => {
    expect(planChange(null, destaque, now, 24900)).toEqual({ kind: "new", startsAt: now });
    expect(planChange(sub({ status: "expired" }), destaque, now, 24900).kind).toBe("new");
  });
  it("plano mais caro: começa ao pagar", () => {
    expect(planChange(sub({}), destaque, now, 24900)).toEqual({ kind: "upgrade", startsAt: now });
  });
  it("plano mais barato: só no fim do período pago", () => {
    expect(planChange(sub({ planId: "topo", priceCents: 49900 }), essencial, now, 24900)).toEqual({ kind: "downgrade", startsAt: in10 });
  });
  it("mesmo plano: bloqueado, ou retomado se a renovação foi cancelada", () => {
    expect(planChange(sub({}), essencial, now, 24900)).toEqual({ kind: "same" });
    expect(planChange(sub({ cancelAtPeriodEnd: true }), essencial, now, 24900)).toEqual({ kind: "resume", startsAt: in10 });
  });
  it("Fundador: planos até o Destaque começam quando o benefício acaba; maiores, na hora", () => {
    const founder = sub({ planId: "destaque", priceCents: 24900, provider: "founder" });
    expect(planChange(founder, destaque, now, 24900)).toEqual({ kind: "after_founder", startsAt: in10 });
    expect(planChange(founder, essencial, now, 24900)).toEqual({ kind: "after_founder", startsAt: in10 });
    expect(planChange(founder, topo, now, 24900)).toEqual({ kind: "upgrade", startsAt: now });
  });
  it("assinatura de exemplo ou vencida não agenda nada", () => {
    expect(planChange(sub({ provider: "sample", periodEnd: null }), essencial, now, 24900).kind).toBe("new");
    expect(planChange(sub({ periodEnd: new Date("2026-12-01T00:00:00Z"), status: "past_due" }), essencial, now, 24900)).toEqual({ kind: "new", startsAt: now });
  });
  it("primeiro vencimento no horário de Brasília", () => {
    expect(firstDueDate(now, now)).toBe("2026-12-05");
    expect(firstDueDate(new Date("2026-12-06T02:00:00Z"), now)).toBe("2026-12-05"); // 23h em Brasília
    expect(firstDueDate(in10, now)).toBe("2026-12-15");
  });
});

describe("vigência e limites", () => {
  it("assinatura paga tem 5 dias de tolerância; cancelada não", () => {
    const base = { status: "past_due", provider: "asaas", currentPeriodEnd: new Date("2026-12-02T00:00:00Z"), cancelAtPeriodEnd: false };
    expect(isLive(base, now)).toBe(true);
    expect(isLive({ ...base, cancelAtPeriodEnd: true }, now)).toBe(false);
    expect(isLive({ ...base, currentPeriodEnd: new Date("2026-11-29T00:00:00Z") }, now)).toBe(false);
    expect(isLive({ ...base, provider: "founder" }, now)).toBe(false);
    expect(isLive({ ...base, currentPeriodEnd: null, provider: "sample", status: "active" }, now)).toBe(true);
  });
  it("excedente de anúncios no rebaixamento", () => {
    expect(excessListings(30, 5)).toBe(25);
    expect(excessListings(3, 5)).toBe(0);
    expect(excessListings(300, null)).toBe(0);
  });
  it("contador do Fundador", () => {
    expect(founderRemaining(0, RULES.founderSlots)).toBe(100);
    expect(founderRemaining(37, RULES.founderSlots)).toBe(63);
    expect(founderRemaining(120, RULES.founderSlots)).toBe(0);
  });
  it("tabela de planos segue o enunciado", () => {
    expect(plansFor("broker").map((p) => [p.id, p.priceCents, p.maxActiveListings, p.weeklyBoosts])).toEqual([
      ["gratis", 0, 5, 0], ["essencial", 9900, 30, 2], ["destaque", 24900, 100, 10], ["topo", 49900, null, 30], ["imobiliaria", 99000, null, 50],
    ]);
    expect(planById("imobiliaria")?.maxSeats).toBe(10);
    expect(planById("proprietario")).toMatchObject({ priceCents: 3900, maxActiveListings: 1, weeklyBoosts: 0 });
    expect(plansFor("investor").map((p) => p.priceCents)).toEqual([4900, 14900, 39900]);
    expect(new Set(PLANS.map((p) => p.id)).size).toBe(PLANS.length);
  });
});

describe("webhooks do Asaas", () => {
  const payment = {
    object: "payment", id: "pay_123", customer: "cus_1", subscription: "sub_9", value: 249, billingType: "PIX",
    dueDate: "2026-12-05", paymentDate: "2026-12-05", clientPaymentDate: "2026-12-05", invoiceUrl: "https://sandbox.asaas.com/i/abc",
  };
  it.each([
    ["PAYMENT_CREATED", "created"], ["PAYMENT_UPDATED", "updated"], ["PAYMENT_CONFIRMED", "paid"], ["PAYMENT_RECEIVED", "paid"],
    ["PAYMENT_OVERDUE", "overdue"], ["PAYMENT_REFUNDED", "refunded"], ["PAYMENT_CHARGEBACK_REQUESTED", "refunded"], ["PAYMENT_DELETED", "deleted"],
  ])("%s → %s", (event, kind) => {
    const e = normalizeAsaasEvent({ id: "evt_1", event, payment });
    expect(e).toMatchObject({ type: "payment", kind, subscriptionRef: "sub_9" });
  });
  it("converte valor e datas", () => {
    const e = normalizeAsaasEvent({ id: "evt_1", event: "PAYMENT_RECEIVED", payment });
    if (e.type !== "payment") throw new Error("tipo");
    expect(e.payment).toEqual({
      id: "pay_123", amountCents: 24900, billingType: "PIX", dueDate: "2026-12-05",
      paidAt: "2026-12-05T15:00:00.000Z", invoiceUrl: "https://sandbox.asaas.com/i/abc",
    });
  });
  it("cobrança avulsa e eventos não usados são ignorados", () => {
    expect(normalizeAsaasEvent({ id: "e", event: "PAYMENT_RECEIVED", payment: { ...payment, subscription: null } }).type).toBe("ignored");
    expect(normalizeAsaasEvent({ id: "e", event: "PAYMENT_AWAITING_RISK_ANALYSIS", payment }).type).toBe("ignored");
    expect(normalizeAsaasEvent({ id: "e" }).type).toBe("ignored");
  });
  it("assinatura removida no Asaas", () => {
    expect(normalizeAsaasEvent({ id: "e", event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_9" } })).toEqual({ type: "subscription_ended", subscriptionRef: "sub_9" });
  });
});

describe("CPF/CNPJ", () => {
  it("valida CNPJ", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11.222.333/0001-82")).toBe(false);
    expect(isValidCnpj("00000000000000")).toBe(false);
    expect(isValidCpfCnpj("529.982.247-25")).toBe(true);
    expect(isValidCpfCnpj("11222333000181")).toBe(true);
    expect(isValidCpfCnpj("123")).toBe(false);
  });
});
