import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { planRow, subscriptionState, toCurrent } from "@/lib/data/subscription";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payment";
import { formatPlanPrice, planChange } from "@/lib/domain/plans";
import { formatDate } from "@/lib/format";
import { FOUNDER_PLAN_ID, planById } from "@/config/plans";
import { CheckoutForm } from "@/components/plans/CheckoutForm";
import { primaryButton } from "@/components/forms/ui";

export const metadata: Metadata = { title: "Assinar plano", robots: { index: false } };

export default async function CheckoutPage({ params }: PageProps<"/assinar/[plano]">) {
  const { plano } = await params;
  const plan = await planRow(plano);
  if (!plan) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=/assinar/${plan.id}`);
  const back = plan.audience === "investor" ? "/investidor/assinatura" : "/painel/assinatura";
  if (plan.price_cents === 0) redirect(back);

  const db = createAdminClient();
  const [{ data: broker }, { data: owner }] = await Promise.all([
    db.from("brokers").select("creci_status").eq("profile_id", user.id).maybeSingle(),
    db.from("owners").select("profile_id").eq("profile_id", user.id).maybeSingle(),
  ]);

  let blocker: { text: string; href: string; cta: string } | null = null;
  if (plan.audience === "broker" && !broker) {
    blocker = owner
      ? { text: "Este plano é para corretores com CRECI. Como proprietário, o seu plano é o Proprietário.", href: "/assinar/proprietario", cta: "Ver o plano Proprietário" }
      : { text: "Os planos para corretores exigem o cadastro com CRECI.", href: "/painel/cadastro?tipo=corretor", cta: "Fazer o cadastro de corretor" };
  } else if (plan.audience === "broker" && broker?.creci_status !== "approved") {
    blocker = { text: "Os planos ficam disponíveis depois que o seu CRECI for verificado. Os 100 primeiros corretores verificados ganham o plano Destaque por 3 meses.", href: "/painel", cta: "Voltar ao painel" };
  } else if (plan.audience === "owner" && !owner) {
    blocker = { text: "O plano Proprietário é para quem anuncia o próprio imóvel. Faça o cadastro de proprietário primeiro.", href: "/painel/cadastro?tipo=proprietario", cta: "Fazer o cadastro" };
  }

  const state = await subscriptionState(user.id, plan.audience === "investor" ? ["investor"] : ["broker", "owner"]);
  const change = planChange(
    state.current ? toCurrent(state.current) : null,
    { id: plan.id, priceCents: plan.price_cents },
    new Date(),
    planById(FOUNDER_PLAN_ID)?.priceCents ?? 0,
  );
  const provider = getPaymentProvider();
  const config = planById(plan.id);
  const isAgencyPlan = plan.audience === "broker" && (plan.max_seats ?? 1) > 1;

  const when =
    change.kind === "same" ? null
    : change.kind === "new" || change.kind === "upgrade"
      ? `O plano começa assim que o pagamento for confirmado.${change.kind === "upgrade" && state.current ? ` Ele substitui o plano ${state.current.plan.name}.` : ""} Depois, a cobrança se repete todo mês.`
      : change.kind === "after_founder"
        ? `Seu plano grátis do Programa Fundador vale até ${formatDate(change.startsAt)}. A primeira cobrança vence nesse dia; até lá, nada é cobrado.`
        : change.kind === "downgrade"
          ? `Seu plano atual (${state.current?.plan.name}) vale até ${formatDate(change.startsAt)}, já pago. O novo começa nesse dia, com a primeira cobrança.`
          : `Sua assinatura volta a renovar em ${formatDate(change.startsAt)}.`;

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10">
      <Link href="/planos" className="text-sm text-brand-700 underline">Ver todos os planos</Link>
      <h1 className="mt-3 text-2xl font-semibold">Plano {plan.name}</h1>
      <p className="mt-1 text-lg"><strong>{formatPlanPrice(plan.price_cents)}</strong> <span className="text-muted">por mês</span></p>
      {config && (
        <ul className="mt-4 space-y-1 text-sm">
          {config.highlights.map((h) => <li key={h}>• {h}</li>)}
        </ul>
      )}

      {blocker ? (
        <div className="mt-6 rounded-xl border border-line p-5">
          <p>{blocker.text}</p>
          <Link href={blocker.href} className={`${primaryButton} mt-4`}>{blocker.cta}</Link>
        </div>
      ) : change.kind === "same" ? (
        <div className="mt-6 rounded-xl border border-line p-5">
          <p>Este já é o seu plano.</p>
          <Link href={back} className={`${primaryButton} mt-4`}>Ver minha assinatura</Link>
        </div>
      ) : !provider ? (
        <p className="mt-6 rounded-lg bg-amber-50 px-4 py-3 text-amber-900">Os pagamentos ainda não estão disponíveis. Tente mais tarde.</p>
      ) : (
        <section className="mt-6 rounded-xl border border-line p-5">
          <p className="text-sm">{when}</p>
          <p className="mt-2 text-sm text-muted">
            Você paga na página segura do serviço de pagamento, com cartão de crédito, Pix ou boleto. Não recebemos dados do seu cartão. Cancele quando quiser, sem multa.
          </p>
          {provider.id === "fake" && (
            <p className="mt-3 rounded-lg border border-dashed border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Versão de teste: o pagamento é simulado e nada é cobrado.
            </p>
          )}
          <div className="mt-5">
            <CheckoutForm
              planId={plan.id}
              defaultName={user.fullName ?? ""}
              askAgencyName={isAgencyPlan && !state.agencyOwner}
              cpfOnly={plan.audience === "owner"}
              submitLabel={change.kind === "new" || change.kind === "upgrade" ? "Ir para o pagamento" : "Agendar a troca de plano"}
            />
          </div>
        </section>
      )}
    </div>
  );
}
