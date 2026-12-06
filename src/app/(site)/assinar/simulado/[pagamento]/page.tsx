import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatBRL, formatDate } from "@/lib/format";
import { SITE } from "@/config/site";
import { simulatePayment } from "../../actions";
import { primaryButton, secondaryButton } from "@/components/forms/ui";

export const metadata: Metadata = { title: "Pagamento simulado", robots: { index: false } };

const METHODS = [
  { id: "CREDIT_CARD", label: "Cartão de crédito" },
  { id: "PIX", label: "Pix" },
  { id: "BOLETO", label: "Boleto" },
] as const;

/** Imita a página de cobrança do Asaas na versão de teste. Nada é cobrado. */
export default async function SimulatedPaymentPage({ params }: PageProps<"/assinar/simulado/[pagamento]">) {
  if (!SITE.isPreview) notFound();
  const { pagamento } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=/assinar/simulado/${pagamento}`);
  const { data: p } = await createAdminClient()
    .from("payments")
    .select("provider_payment_id, amount_cents, due_date, status, checkouts(profile_id, provider, plans(name))")
    .eq("provider_payment_id", pagamento)
    .maybeSingle();
  const c = p?.checkouts as unknown as { profile_id: string; provider: string; plans: { name: string } } | null;
  if (!p || !c || c.profile_id !== user.id || c.provider !== "fake") notFound();

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <p className="rounded-lg border border-dashed border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Página de pagamento <strong>simulada</strong> (versão de teste). Com o Asaas ligado, aqui abre a página de cobrança dele. Nada é cobrado.
      </p>
      <h1 className="mt-6 text-2xl font-semibold">Plano {c.plans.name}</h1>
      <p className="mt-1">{formatBRL(p.amount_cents)} · vence em {formatDate(p.due_date)}</p>
      {p.status === "paid" ? (
        <p role="status" className="mt-6 rounded-lg bg-brand-50 px-4 py-3 text-brand-900">Esta cobrança já foi paga.</p>
      ) : (
        <>
          <form action={simulatePayment} className="mt-6 space-y-3">
            <input type="hidden" name="paymentId" value={p.provider_payment_id!} />
            <input type="hidden" name="outcome" value="paid" />
            <fieldset>
              <legend className="text-sm font-medium">Forma de pagamento</legend>
              <div className="mt-2 grid gap-2">
                {METHODS.map((m, i) => (
                  <label key={m.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
                    <input type="radio" name="method" value={m.id} defaultChecked={i === 0} /> {m.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit" className={`${primaryButton} w-full`}>Pagar (simulação)</button>
          </form>
          <form action={simulatePayment} className="mt-3">
            <input type="hidden" name="paymentId" value={p.provider_payment_id!} />
            <input type="hidden" name="outcome" value="overdue" />
            <input type="hidden" name="method" value="BOLETO" />
            <button type="submit" className={`${secondaryButton} w-full`}>Simular atraso no pagamento</button>
          </form>
        </>
      )}
    </div>
  );
}
