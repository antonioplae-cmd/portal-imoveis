"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { planRow, subscriptionState, toCurrent } from "@/lib/data/subscription";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaymentProvider, providerById } from "@/lib/payment";
import { cancelAtProviders, processPaymentEvent } from "@/lib/payment/events";
import { PaymentError } from "@/lib/payment/types";
import { firstDueDate, isBilled, planChange } from "@/lib/domain/plans";
import { isValidCpf, isValidCpfCnpj, normalizeCpf } from "@/lib/domain/cpf";
import { hashCpf } from "@/lib/server/hash";
import { FOUNDER_PLAN_ID, planById } from "@/config/plans";
import { SITE } from "@/config/site";

export type CheckoutState = { error?: string; fields?: Record<string, string> };

function returnPath(audience: string) {
  return audience === "investor" ? "/investidor/assinatura" : "/painel/assinatura";
}

const checkoutSchema = z.object({
  planId: z.string().min(1),
  name: z.string().trim().min(3, "Informe o nome completo ou a razão social").max(120),
  cpfCnpj: z.string().trim().refine(isValidCpfCnpj, "CPF ou CNPJ inválido"),
  agencyName: z.string().trim().max(120).optional(),
});

export async function startCheckout(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const fields = Object.fromEntries(["planId", "name", "cpfCnpj", "agencyName"].map((k) => [k, String(formData.get(k) ?? "")]));
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=/assinar/${encodeURIComponent(fields.planId)}`);

  const parsed = checkoutSchema.safeParse({ ...fields, agencyName: fields.agencyName || undefined });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const d = parsed.data;
  const plan = await planRow(d.planId);
  if (!plan || plan.price_cents <= 0) return { error: "Plano não encontrado.", fields };

  const db = createAdminClient();
  const cpfDigits = normalizeCpf(d.cpfCnpj);

  // Quem pode assinar cada plano
  if (plan.audience === "broker") {
    const { data: broker } = await db.from("brokers").select("creci_status").eq("profile_id", user.id).maybeSingle();
    if (!broker) return { error: "Os planos para corretores exigem o cadastro com CRECI.", fields };
    if (broker.creci_status !== "approved") {
      return { error: "Os planos ficam disponíveis depois que o seu CRECI for verificado.", fields };
    }
  } else if (plan.audience === "owner") {
    const { data: owner } = await db.from("owners").select("cpf_hash").eq("profile_id", user.id).maybeSingle();
    if (!owner?.cpf_hash) return { error: "Complete o cadastro de proprietário antes de assinar.", fields };
    if (!isValidCpf(cpfDigits) || hashCpf(cpfDigits) !== owner.cpf_hash) {
      return { error: "Use o mesmo CPF informado no cadastro de proprietário.", fields };
    }
  }

  const state = await subscriptionState(user.id, plan.audience === "investor" ? ["investor"] : ["broker", "owner"]);
  const isAgencyPlan = (plan.max_seats ?? 1) > 1 && plan.audience === "broker";
  if (isAgencyPlan && !state.agencyOwner && !d.agencyName) {
    return { error: "Informe o nome da imobiliária.", fields };
  }
  if (state.viaAgency && !state.agencyOwner && isAgencyPlan) {
    return { error: "Você já faz parte de uma imobiliária. Quem assina o plano é o responsável por ela.", fields };
  }

  const provider = getPaymentProvider();
  if (!provider) return { error: "Os pagamentos ainda não estão disponíveis. Tente mais tarde.", fields };

  const now = new Date();
  const founderPrice = planById(FOUNDER_PLAN_ID)?.priceCents ?? 0;
  const change = planChange(state.current ? toCurrent(state.current) : null, { id: plan.id, priceCents: plan.price_cents }, now, founderPrice);
  if (change.kind === "same") return { error: "Este já é o seu plano.", fields };

  // Uma tentativa de pagamento por vez: desiste das anteriores
  const { data: open } = await db
    .from("checkouts")
    .select("id, provider, provider_subscription_id")
    .eq("profile_id", user.id)
    .eq("audience", plan.audience)
    .eq("status", "pending");
  for (const c of open ?? []) {
    if (c.provider_subscription_id) await cancelAtProviders([{ provider: c.provider, id: c.provider_subscription_id }]);
    await db.from("checkouts").update({ status: "canceled" }).eq("id", c.id);
  }

  const cpfHash = hashCpf(cpfDigits);
  const { data: previous } = await db
    .from("checkouts")
    .select("provider_customer_id")
    .eq("profile_id", user.id)
    .eq("provider", provider.id)
    .contains("metadata", { cpf_hash: cpfHash })
    .not("provider_customer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: checkout, error: insertError } = await db
    .from("checkouts")
    .insert({
      profile_id: user.id,
      plan_id: plan.id,
      audience: plan.audience,
      provider: provider.id,
      starts_at: change.startsAt.toISOString(),
      agency_id: isAgencyPlan ? state.agencyOwner?.agencyId ?? null : null,
      metadata: { cpf_hash: cpfHash, change: change.kind, agency_name: d.agencyName ?? null },
    })
    .select("id")
    .single();
  if (insertError || !checkout) {
    console.error(insertError);
    return { error: "Não foi possível iniciar a assinatura. Tente de novo.", fields };
  }

  const { data: profile } = await db.from("profiles").select("phone").eq("id", user.id).single();
  let created;
  try {
    created = await provider.createSubscription({
      checkoutId: checkout.id,
      customer: { name: d.name, email: user.email ?? "", cpfCnpj: cpfDigits, phone: profile?.phone, existingId: previous?.provider_customer_id },
      plan: { id: plan.id, name: plan.name, priceCents: plan.price_cents },
      firstDueDate: firstDueDate(change.startsAt, now),
    });
  } catch (e) {
    console.error("[checkout]", e);
    await db.from("checkouts").update({ status: "failed" }).eq("id", checkout.id);
    const detail = e instanceof PaymentError ? ` (${e.message})` : "";
    return { error: `O serviço de pagamento recusou o pedido${detail}. Confira os dados e tente de novo.`, fields };
  }

  await db
    .from("checkouts")
    .update({
      provider_customer_id: created.customerId,
      provider_subscription_id: created.subscriptionId,
      invoice_url: created.firstPayment?.invoiceUrl ?? null,
    })
    .eq("id", checkout.id);
  if (created.firstPayment) {
    const p = created.firstPayment;
    await db.rpc("record_payment", {
      p_provider: provider.id,
      p_subscription_ref: created.subscriptionId,
      p_payment_id: p.id,
      p_kind: "created",
      p_amount_cents: p.amountCents,
      p_billing_type: p.billingType,
      p_due_date: p.dueDate,
      p_paid_at: null,
      p_invoice_url: p.invoiceUrl,
    });
  }

  // Plano mais barato: o atual deixa de renovar e vale até o fim do período
  if (change.kind === "downgrade" && state.current) {
    await db
      .from("subscriptions")
      .update({ cancel_at_period_end: true, canceled_at: now.toISOString() })
      .eq("id", state.current.id);
    if (state.current.provider_subscription_id && isBilled(state.current.provider)) {
      await cancelAtProviders([{ provider: state.current.provider, id: state.current.provider_subscription_id }]);
    }
  }

  revalidatePath(returnPath(plan.audience));
  if (change.kind === "new" || change.kind === "upgrade") {
    if (created.firstPayment?.invoiceUrl) redirect(created.firstPayment.invoiceUrl);
    redirect(`${returnPath(plan.audience)}?checkout=aguardando`);
  }
  redirect(`${returnPath(plan.audience)}?checkout=agendado`);
}

async function ownCheckout(checkoutId: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  const { data } = await createAdminClient()
    .from("checkouts")
    .select("id, profile_id, audience, provider, provider_subscription_id, status")
    .eq("id", checkoutId)
    .single();
  if (!data || data.profile_id !== user.id) throw new Error("Pedido não encontrado");
  return data;
}

/** Desiste de um pagamento pendente ou de uma troca agendada ainda não paga */
export async function cancelCheckout(formData: FormData) {
  const c = await ownCheckout(z.uuid().parse(formData.get("checkoutId")));
  if (c.status !== "pending") throw new Error("Este pedido não pode mais ser cancelado");
  if (c.provider_subscription_id) await cancelAtProviders([{ provider: c.provider, id: c.provider_subscription_id }]);
  await createAdminClient().from("checkouts").update({ status: "canceled" }).eq("id", c.id);
  revalidatePath(returnPath(c.audience));
}

/** Cancela a renovação: o plano vale até o fim do período já pago */
export async function cancelSubscription(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  const id = z.uuid().parse(formData.get("subscriptionId"));
  const db = createAdminClient();
  const { data: s } = await db
    .from("subscriptions")
    .select("id, profile_id, agency_id, audience, provider, provider_subscription_id, status, agencies(owner_profile_id)")
    .eq("id", id)
    .single();
  const agencyOwner = (s?.agencies as unknown as { owner_profile_id: string } | null)?.owner_profile_id;
  if (!s || (s.profile_id !== user.id && agencyOwner !== user.id)) throw new Error("Assinatura não encontrada");
  if (!isBilled(s.provider)) throw new Error("Esta assinatura não tem cobrança para cancelar");

  if (s.provider_subscription_id) {
    const provider = providerById(s.provider);
    await provider?.cancelSubscription(s.provider_subscription_id);
  }
  await db.from("subscriptions").update({ cancel_at_period_end: true, canceled_at: new Date().toISOString() }).eq("id", s.id);
  await db.from("audit_log").insert({ actor_id: user.id, action: "subscription_canceled", target_table: "subscriptions", target_id: s.id, details: {} });
  revalidatePath(returnPath(s.audience));
}

const simulateSchema = z.object({
  paymentId: z.string().startsWith("fake_pay_"),
  method: z.enum(["CREDIT_CARD", "PIX", "BOLETO"]),
  outcome: z.enum(["paid", "overdue"]),
});

/** Página de pagamento simulada: dispara o mesmo processamento do webhook real */
export async function simulatePayment(formData: FormData) {
  if (!SITE.isPreview) throw new Error("Pagamento simulado indisponível");
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  const d = simulateSchema.parse(Object.fromEntries(formData));
  const db = createAdminClient();
  const { data: p } = await db
    .from("payments")
    .select("provider_payment_id, amount_cents, due_date, checkouts(profile_id, audience, provider, provider_subscription_id)")
    .eq("provider_payment_id", d.paymentId)
    .single();
  const c = p?.checkouts as unknown as { profile_id: string; audience: string; provider: string; provider_subscription_id: string } | null;
  if (!p || !c || c.profile_id !== user.id || c.provider !== "fake") throw new Error("Cobrança não encontrada");

  await processPaymentEvent({
    provider: "fake",
    eventId: `fake_evt_${randomUUID()}`,
    type: d.outcome === "paid" ? "PAYMENT_RECEIVED" : "PAYMENT_OVERDUE",
    payload: { simulated: true, payment: d.paymentId, method: d.method },
    event: {
      type: "payment",
      kind: d.outcome,
      subscriptionRef: c.provider_subscription_id,
      payment: {
        id: d.paymentId,
        amountCents: p.amount_cents,
        billingType: d.method,
        dueDate: p.due_date,
        paidAt: d.outcome === "paid" ? new Date().toISOString() : null,
        invoiceUrl: null,
      },
    },
  });
  revalidatePath(returnPath(c.audience));
  redirect(`${returnPath(c.audience)}?checkout=${d.outcome === "paid" ? "pago" : "atrasado"}`);
}
