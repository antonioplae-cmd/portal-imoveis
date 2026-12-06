import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { activePlans, subscriptionState } from "@/lib/data/subscription";
import { SubscriptionOverview } from "@/components/plans/SubscriptionOverview";

export const metadata: Metadata = { title: "Assinatura de investidor", robots: { index: false } };

export default async function InvestorSubscriptionPage({ searchParams }: PageProps<"/investidor/assinatura">) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/investidor/assinatura");
  const { checkout } = await searchParams;
  const [state, plans] = await Promise.all([subscriptionState(user.id, ["investor"]), activePlans("investor")]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Assinatura de investidor</h1>
        <p className="mt-1 text-sm text-muted">
          Alertas de imóveis abaixo do preço médio do bairro e análise de preço por imóvel. As informações são estimativas a partir
          dos anúncios do site e não são recomendação de investimento.
        </p>
      </div>
      <SubscriptionOverview state={state} plans={plans} flash={typeof checkout === "string" ? checkout : undefined} fallbackLabel="Sem assinatura" />
    </div>
  );
}
