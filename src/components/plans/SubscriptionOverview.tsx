import Link from "next/link";
import type { PlanRow, SubscriptionState } from "@/lib/data/subscription";
import { cancelCheckout, cancelSubscription } from "@/app/(site)/assinar/actions";
import { formatBRL, formatDate } from "@/lib/format";
import { isBilled } from "@/lib/domain/plans";
import { PlanCard, PlanLink } from "./PlanCard";
import { secondaryButton } from "@/components/forms/ui";

const FLASH: Record<string, string> = {
  pago: "Pagamento confirmado. Obrigado!",
  aguardando: "Pedido criado. Assim que o pagamento for confirmado, o plano começa a valer.",
  agendado: "Troca de plano agendada.",
  atrasado: "Pagamento marcado como atrasado (simulação).",
};

const METHOD: Record<string, string> = { CREDIT_CARD: "Cartão", PIX: "Pix", BOLETO: "Boleto" };
const PAYMENT_STATUS: Record<string, string> = {
  pending: "Aguardando", paid: "Pago", overdue: "Vencido", refunded: "Estornado", canceled: "Cancelado",
};

export type Usage = { active: number; limitPaused: number; freeLimit: number | null };

export function SubscriptionOverview({
  state,
  plans,
  flash,
  usage,
  fallbackLabel,
}: {
  state: SubscriptionState;
  plans: PlanRow[];
  flash?: string;
  /** Só para anunciantes */
  usage?: Usage;
  /** Texto quando não há assinatura (ex.: "Grátis") */
  fallbackLabel: string;
}) {
  const cur = state.current;
  const canManage = !!cur && (!state.viaAgency || !!state.agencyOwner);
  const billed = !!cur && isBilled(cur.provider);

  // Limite que passa a valer no fim do período (troca agendada, cancelamento ou fim do Fundador)
  const endsAt = cur?.current_period_end ?? null;
  const ending = !!cur && !!endsAt && (cur.cancel_at_period_end || cur.provider === "founder" || !!state.scheduled);
  const nextLimit = state.scheduled ? state.scheduled.plan.max_active_listings : usage?.freeLimit ?? 0;
  const overNext = usage && ending && nextLimit !== null && usage.active > nextLimit ? usage.active - nextLimit : 0;

  return (
    <div className="space-y-6">
      {flash && FLASH[flash] && <p role="status" className="rounded-lg bg-brand-50 px-4 py-3 text-brand-900">{FLASH[flash]}</p>}

      <section className="rounded-xl border border-line p-5" aria-labelledby="plano-atual">
        <h2 id="plano-atual" className="text-sm font-semibold uppercase tracking-wide text-muted">Plano atual</h2>
        {cur ? (
          <>
            <p className="mt-1 text-2xl font-bold" data-testid="current-plan">{cur.plan.name}</p>
            <p className="mt-1 text-sm text-muted">
              {cur.provider === "founder" && <>Programa Fundador: grátis até {formatDate(cur.current_period_end)}.</>}
              {state.viaAgency && <>Plano da imobiliária{state.agencyOwner ? ` ${state.agencyOwner.name}` : ""}. </>}
              {cur.provider === "sample" && <>Assinatura de exemplo. </>}
              {billed && cur.status === "past_due" && <strong className="text-red-700">Pagamento em atraso. </strong>}
              {billed && cur.cancel_at_period_end && <>Renovação cancelada: vale até {formatDate(cur.current_period_end)}.</>}
              {billed && !cur.cancel_at_period_end && cur.current_period_end && <>Próxima cobrança em {formatDate(cur.current_period_end)} · {formatBRL(cur.plan.price_cents)}.</>}
              {cur.provider === "preview" && <>Período de teste até {formatDate(cur.current_period_end)}.</>}
            </p>
            {canManage && billed && !cur.cancel_at_period_end && !state.scheduled && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold text-brand-700">Cancelar a assinatura</summary>
                <form action={cancelSubscription} className="mt-3 rounded-lg bg-surface p-4 text-sm">
                  <input type="hidden" name="subscriptionId" value={cur.id} />
                  <p>
                    O plano continua valendo até {formatDate(cur.current_period_end)}, já pago. Depois, a conta volta para {fallbackLabel}
                    {usage?.freeLimit != null ? ` (até ${usage.freeLimit} ${usage.freeLimit === 1 ? "anúncio ativo" : "anúncios ativos"})` : ""}. Não há multa.
                  </p>
                  <button type="submit" className={`${secondaryButton} mt-3`}>Confirmar cancelamento</button>
                </form>
              </details>
            )}
          </>
        ) : (
          <p className="mt-1 text-2xl font-bold" data-testid="current-plan">{fallbackLabel}</p>
        )}
      </section>

      {state.pending && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
          <h2 className="font-semibold">Aguardando o pagamento do plano {state.pending.plan.name}</h2>
          <p className="mt-1 text-sm">Quando o pagamento for confirmado (Pix e cartão na hora; boleto em até 3 dias úteis), o plano começa a valer.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {state.pending.invoice_url && <PaymentLink url={state.pending.invoice_url}>Abrir a página de pagamento</PaymentLink>}
            <form action={cancelCheckout}>
              <input type="hidden" name="checkoutId" value={state.pending.id} />
              <button type="submit" className={secondaryButton}>Desistir</button>
            </form>
          </div>
        </section>
      )}

      {state.scheduled && (
        <section className="rounded-xl border border-line p-5">
          <h2 className="font-semibold">Troca agendada: plano {state.scheduled.plan.name} a partir de {formatDate(state.scheduled.starts_at)}</h2>
          <p className="mt-1 text-sm text-muted">
            {state.scheduled.status === "paid"
              ? "A primeira cobrança já foi paga."
              : `A primeira cobrança (${formatBRL(state.scheduled.plan.price_cents)}) vence nesse dia. Você pode pagar antes, se preferir.`}
          </p>
          {state.scheduled.status === "pending" && (
            <div className="mt-3 flex flex-wrap gap-3">
              {state.scheduled.invoice_url && <PaymentLink url={state.scheduled.invoice_url}>Pagar agora</PaymentLink>}
              <form action={cancelCheckout}>
                <input type="hidden" name="checkoutId" value={state.scheduled.id} />
                <button type="submit" className={secondaryButton}>Cancelar a troca</button>
              </form>
            </div>
          )}
        </section>
      )}

      {overNext > 0 && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          A partir de {formatDate(endsAt)} o limite passa a ser {nextLimit} {nextLimit === 1 ? "anúncio ativo" : "anúncios ativos"} e você tem {usage!.active}.
          Os mais recentes continuam no ar e {overNext === 1 ? "o mais antigo é pausado" : `os ${overNext} mais antigos são pausados`}. Depois você escolhe quais manter.
        </p>
      )}
      {!!usage?.limitPaused && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {usage.limitPaused === 1 ? "1 anúncio está pausado" : `${usage.limitPaused} anúncios estão pausados`} pelo limite do plano.{" "}
          <Link href="/painel/assinatura/limite" className="font-semibold underline">Escolher quais ficam no ar</Link>
        </p>
      )}

      {(!state.viaAgency || state.agencyOwner) && (
        <section aria-labelledby="trocar">
          <h2 id="trocar" className="text-lg font-semibold">{cur ? "Trocar de plano" : "Escolha um plano"}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {plans.map((p) => {
              const isCurrent = cur?.plan_id === p.id && !cur.cancel_at_period_end && cur.provider !== "founder";
              const isFree = p.price_cents === 0;
              return (
                <PlanCard
                  key={p.id}
                  planId={p.id}
                  name={p.name}
                  priceCents={p.price_cents}
                  highlight={cur ? cur.plan_id === p.id : isFree}
                  badge={cur?.plan_id === p.id ? (cur.provider === "founder" ? "Fundador" : "Atual") : !cur && isFree ? "Atual" : undefined}
                  action={
                    isFree ? (
                      <p className="text-center text-xs text-muted">{cur && billed ? "Para voltar ao Grátis, cancele a assinatura." : "Sem cobrança."}</p>
                    ) : isCurrent ? (
                      <p className="text-center text-sm font-semibold text-muted">Seu plano</p>
                    ) : (
                      <PlanLink href={`/assinar/${p.id}`} primary={!cur || p.price_cents > (cur?.plan.price_cents ?? 0)}>
                        {cur?.plan_id === p.id ? "Continuar com este plano" : cur ? "Mudar para este" : "Assinar"}
                      </PlanLink>
                    )
                  }
                />
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="historico">
        <h2 id="historico" className="text-lg font-semibold">Pagamentos</h2>
        {state.payments.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nenhum pagamento ainda.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="border-b border-line text-muted">
                <tr><th className="py-2 font-medium">Vencimento</th><th className="font-medium">Plano</th><th className="font-medium">Valor</th><th className="font-medium">Forma</th><th className="font-medium">Situação</th><th /></tr>
              </thead>
              <tbody>
                {state.payments.map((p) => (
                  <tr key={p.id} className="border-b border-line">
                    <td className="py-2">{formatDate(p.due_date)}</td>
                    <td>{p.plan_name}</td>
                    <td>{formatBRL(p.amount_cents)}</td>
                    <td>{p.billing_type ? METHOD[p.billing_type] ?? "—" : "—"}</td>
                    <td>{PAYMENT_STATUS[p.status] ?? p.status}</td>
                    <td className="text-right">
                      {p.invoice_url && p.status !== "canceled" && <PaymentLink url={p.invoice_url} plain>{p.status === "paid" ? "Recibo" : "Pagar"}</PaymentLink>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function PaymentLink({ url, children, plain }: { url: string; children: React.ReactNode; plain?: boolean }) {
  const external = /^https?:\/\//.test(url);
  const cls = plain ? "font-semibold text-brand-700 underline" : "inline-flex items-center rounded-lg bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800";
  return external ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className={cls}>{children}<span className="sr-only"> (abre em nova aba)</span></a>
  ) : (
    <Link href={url} className={cls}>{children}</Link>
  );
}
