import type { Metadata } from "next";
import Link from "next/link";
import { activePlans } from "@/lib/data/subscription";
import { formatPlanPrice } from "@/lib/domain/plans";
import { planById } from "@/config/plans";
import { RULES } from "@/config/rules";
import { SITE } from "@/config/site";
import { FounderCounter } from "@/components/plans/FounderCounter";
import { PlanCard, PlanLink } from "@/components/plans/PlanCard";

export const metadata: Metadata = {
  title: "Planos e preços",
  description: `Planos para corretores, proprietários e investidores no ${SITE.name}. Sem cobrança por lead, cancele quando quiser.`,
};

const POSITION: Record<string, string> = {
  gratis: "Padrão",
  essencial: "Padrão (destaques na home da cidade)",
  destaque: "Faixa \"Destaque\", acima do padrão",
  topo: "Faixa \"Topo\", no alto da busca e da home",
  imobiliaria: "Igual ao Topo",
};
const VIDEOS: Record<string, string> = {
  gratis: "Não", essencial: "Sim", destaque: "Sim, com prioridade", topo: "Sim, prioridade máxima", imobiliaria: "Sim",
};

export default async function PlansPage() {
  const plans = await activePlans();
  const brokers = plans.filter((p) => p.audience === "broker");
  const owner = plans.find((p) => p.audience === "owner");
  const investors = plans.filter((p) => p.audience === "investor");

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10">
      <h1 className="text-3xl font-semibold">Planos e preços</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Quem procura imóvel usa o site de graça. Quem anuncia paga uma assinatura mensal fixa: <strong className="text-ink">nunca cobramos por contato recebido</strong>.
        Cancele quando quiser, sem multa.
      </p>

      <section className="mt-8 rounded-2xl bg-brand-900 p-6 text-white sm:p-8" aria-labelledby="fundador">
        <h2 id="fundador" className="text-2xl font-semibold">Programa Fundador</h2>
        <p className="mt-2 max-w-2xl text-brand-100">
          Os {RULES.founderSlots} primeiros corretores com CRECI verificado ganham o plano Destaque grátis por {RULES.founderMonths} meses.
          Não pedimos cartão. No fim do período, você escolhe um plano ou continua no Grátis.
        </p>
        <div className="mt-5"><FounderCounter tone="dark" /></div>
        <Link href="/cadastrar?perfil=corretor" className="mt-5 inline-flex rounded-lg bg-white px-5 py-2.5 font-semibold text-brand-900 hover:bg-brand-50">
          Cadastrar meu CRECI
        </Link>
      </section>

      <section className="mt-12" aria-labelledby="corretores">
        <h2 id="corretores" className="text-2xl font-semibold">Para corretores e imobiliárias</h2>
        <p className="mt-1 text-sm text-muted">
          Todos os anúncios ativos aparecem na busca, em qualquer plano. Os destaques ficam em faixas identificadas.{" "}
          <Link href="/como-ordenamos" className="underline">Como ordenamos</Link>
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {brokers.map((p) => (
            <PlanCard
              key={p.id}
              planId={p.id}
              name={p.name}
              priceCents={p.price_cents}
              highlight={p.id === "destaque"}
              badge={p.id === "destaque" ? "Grátis no Fundador" : undefined}
              action={
                p.price_cents === 0
                  ? <PlanLink href="/cadastrar?perfil=corretor">Começar grátis</PlanLink>
                  : <PlanLink href={`/assinar/${p.id}`} primary={p.id === "destaque"}>Assinar</PlanLink>
              }
            />
          ))}
        </div>

        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <caption className="sr-only">Comparação dos planos para corretores</caption>
            <thead className="border-b border-line text-muted">
              <tr>
                <th scope="col" className="py-2 font-medium">Plano</th>
                <th scope="col" className="font-medium">Preço/mês</th>
                <th scope="col" className="font-medium">Anúncios ativos</th>
                <th scope="col" className="font-medium">Destaques por semana</th>
                <th scope="col" className="font-medium">Posição na busca</th>
                <th scope="col" className="font-medium">Vídeos no feed</th>
              </tr>
            </thead>
            <tbody>
              {brokers.map((p) => (
                <tr key={p.id} className="border-b border-line">
                  <th scope="row" className="py-2 font-semibold">{p.name}</th>
                  <td>{formatPlanPrice(p.price_cents)}</td>
                  <td>{p.max_active_listings === null ? `Ilimitado${p.max_seats && p.max_seats > 1 ? `, até ${p.max_seats} corretores` : ""}` : p.max_active_listings}</td>
                  <td>{p.weekly_boosts}</td>
                  <td>{POSITION[p.id] ?? "Padrão"}</td>
                  <td>{VIDEOS[p.id] ?? "Não"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {owner && (
        <section className="mt-12" aria-labelledby="proprietarios">
          <h2 id="proprietarios" className="text-2xl font-semibold">Para proprietários</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Para quem anuncia o próprio imóvel, sem corretor. Exige CPF, telefone confirmado e a declaração de que você é o dono. O anúncio passa pela moderação antes de entrar no ar.
          </p>
          <div className="mt-6 max-w-sm">
            <PlanCard planId={owner.id} name={owner.name} priceCents={owner.price_cents} action={<PlanLink href="/cadastrar?perfil=proprietario" primary>Anunciar meu imóvel</PlanLink>} />
          </div>
        </section>
      )}

      <section className="mt-12" aria-labelledby="investidores">
        <h2 id="investidores" className="text-2xl font-semibold">Para investidores</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Alertas de imóveis anunciados abaixo do preço médio do bairro. As informações são estimativas e não são recomendação de investimento.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {investors.map((p) => (
            <PlanCard key={p.id} planId={p.id} name={p.name} priceCents={p.price_cents} action={<PlanLink href={`/assinar/${p.id}`}>Assinar</PlanLink>} />
          ))}
        </div>
      </section>

      <section className="mt-12 max-w-3xl" aria-labelledby="duvidas">
        <h2 id="duvidas" className="text-2xl font-semibold">Dúvidas frequentes</h2>
        <dl className="mt-4 space-y-5">
          <div>
            <dt className="font-semibold">Como é feito o pagamento?</dt>
            <dd className="mt-1 text-muted">Por cartão de crédito, Pix ou boleto, na página segura do serviço de pagamento. Não recebemos os dados do seu cartão. A cobrança é mensal e automática.</dd>
          </div>
          <div>
            <dt className="font-semibold">Posso trocar de plano?</dt>
            <dd className="mt-1 text-muted">Sim. Para um plano maior, a troca vale assim que o pagamento for confirmado. Para um plano menor, o atual continua até o fim do mês já pago e o novo começa depois.</dd>
          </div>
          <div>
            <dt className="font-semibold">E se eu tiver mais anúncios do que o novo plano permite?</dt>
            <dd className="mt-1 text-muted">Os anúncios continuam no ar até o fim do período pago. Depois, os mais recentes ficam ativos e os demais são pausados (não apagados). Você escolhe quais manter a qualquer momento.</dd>
          </div>
          <div>
            <dt className="font-semibold">Como cancelo?</dt>
            <dd className="mt-1 text-muted">No painel, em Assinatura. O plano vale até o fim do período pago e depois a conta volta para o Grátis{planById("gratis") ? ` (${planById("gratis")!.maxActiveListings} anúncios ativos)` : ""}. Não há multa.</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
