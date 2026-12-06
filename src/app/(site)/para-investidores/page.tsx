import type { Metadata } from "next";
import Link from "next/link";
import { activePlans } from "@/lib/data/subscription";
import { formatPlanPrice } from "@/lib/domain/plans";
import { createClient } from "@/lib/supabase/server";
import { RULES } from "@/config/rules";
import { SITE } from "@/config/site";
import { plural } from "@/lib/format";

export const metadata: Metadata = {
  title: "Para investidores: imóveis abaixo do preço do bairro",
  description: `Alertas de imóveis anunciados abaixo da mediana do m² do bairro, com os comparáveis usados no cálculo. ${SITE.name}.`,
  alternates: { canonical: "/para-investidores" },
};

export default async function ForInvestorsPage() {
  const supabase = await createClient();
  const [plans, below] = await Promise.all([
    activePlans("investor"),
    supabase.from("listing_price_evals").select("listing_id", { count: "exact", head: true }).lt("ratio", RULES.priceBadge.belowRatio).gte("comparables", RULES.priceBadge.minComparables),
  ]);
  const belowCount = below.count ?? 0;
  const pct = (x: number) => `${Math.round(x * 100)}%`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <p className="text-sm font-medium text-brand-700">Para investidores</p>
      <h1 className="mt-2 max-w-3xl text-4xl font-semibold leading-tight sm:text-5xl">Imóveis anunciados abaixo do preço do bairro</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">
        Agora há {plural(belowCount, "anúncio", "anúncios")} com o m² abaixo de {pct(RULES.priceBadge.belowRatio)} da mediana de imóveis parecidos no mesmo bairro.
        Receba os novos por e-mail, filtrados por cidade, tipo e desconto mínimo.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/cadastrar?perfil=investidor" className="rounded-lg bg-brand-900 px-5 py-3 font-semibold text-white hover:bg-brand-800">Criar conta de investidor</Link>
        <Link href="/planos#investidores" className="rounded-lg border border-line px-5 py-3 font-semibold hover:bg-surface">Ver planos</Link>
      </div>

      <section className="mt-14" aria-labelledby="calculo">
        <h2 id="calculo" className="text-2xl font-semibold">Como o preço é comparado</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-muted">
          <li>Comparamos o preço por m² com a mediana dos anúncios ativos do mesmo tipo, bairro e faixa de quartos.</li>
          <li>Com menos de {RULES.priceBadge.minComparables} imóveis parecidos, não mostramos o selo. Mostramos sempre quantos comparáveis foram usados.</li>
          <li>Abaixo de {pct(RULES.priceBadge.belowRatio)} da mediana: &quot;abaixo da média&quot;. Entre {pct(RULES.priceBadge.belowRatio)} e {pct(RULES.priceBadge.aboveRatio)}: &quot;na média&quot;. Acima: &quot;acima da média&quot;.</li>
          <li>É preço anunciado, não preço de venda. Não é recomendação de investimento: confira o imóvel, a documentação e o mercado antes de decidir.</li>
        </ul>
      </section>

      {plans.length > 0 && (
        <section className="mt-14" aria-labelledby="planos">
          <h2 id="planos" className="text-2xl font-semibold">Planos</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3">
            {plans.map((p) => (
              <li key={p.id} className="rounded-xl border border-line p-5">
                <p className="font-semibold">{p.name}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{formatPlanPrice(p.price_cents)}<span className="text-sm font-normal text-muted">/mês</span></p>
                <p className="mt-2 text-sm text-muted">{p.max_cities ? plural(p.max_cities, "cidade", "cidades") : "Cidades ilimitadas"}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
