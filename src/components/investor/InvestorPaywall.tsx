import Link from "next/link";

/** Para quem entra na área do investidor sem um plano vigente */
export function InvestorPaywall({ feature }: { feature: string }) {
  return (
    <div className="rounded-xl border border-line bg-white p-6 sm:p-8">
      <h1 className="text-2xl font-semibold">{feature}</h1>
      <p className="mt-2 max-w-xl text-muted">
        Esta parte é para assinantes dos planos de investidor. Você recebe alertas de imóveis anunciados abaixo do preço médio do bairro e
        vê a análise de preço de cada um, sempre com a base do cálculo.
      </p>
      <Link href="/investidor/assinatura" className="mt-5 inline-block rounded-lg bg-brand-900 px-5 py-3 font-medium text-paper hover:bg-brand-800">
        Ver planos de investidor
      </Link>
      <p className="mt-4 text-xs text-muted">As informações são estimativas a partir dos anúncios do site e não são recomendação de investimento.</p>
    </div>
  );
}

export const INVESTOR_DISCLAIMER =
  "Estimativas feitas só com os anúncios ativos no site (preço pedido, não preço de venda). Não são avaliação do imóvel nem recomendação de investimento.";
