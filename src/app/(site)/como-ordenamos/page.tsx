import type { Metadata } from "next";
import { RULES } from "@/config/rules";
import { VISIT_RULES } from "@/lib/domain/visits";

export const metadata: Metadata = { title: "Como ordenamos os anúncios" };

export default function HowWeRankPage() {
  const { topoPerPage, destaquePerPage, pageSize } = RULES.search;
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 leading-relaxed">
      <h1 className="text-3xl font-semibold">Como ordenamos os anúncios</h1>
      <p className="mt-4 text-lg text-muted">
        Queremos que você encontre o imóvel certo e que todo anunciante tenha uma chance justa. Por isso a regra é pública.
      </p>

      <h2 className="mt-10 text-xl font-semibold">1. Faixas pagas sempre identificadas</h2>
      <p className="mt-2">
        Corretores assinantes podem destacar alguns anúncios por semana. Um anúncio destacado aparece por 7 dias em uma faixa com rótulo
        visível no alto dos resultados: <strong>Topo</strong> (planos Topo e Imobiliária) ou <strong>Destaque</strong> (plano Destaque).
        No plano Essencial, o destaque aparece na página inicial da cidade e no feed de vídeos, mas não muda a posição na busca.
      </p>
      <p className="mt-2">
        Cada página de {pageSize} resultados mostra no máximo {topoPerPage} anúncios na faixa Topo e {destaquePerPage} na faixa Destaque.
        Quando há mais anúncios destacados do que lugares, eles se revezam: a ordem do rodízio muda todo dia e cada página mostra o próximo grupo.
      </p>

      <h2 className="mt-10 text-xl font-semibold">2. Dentro de cada faixa, vale a relevância</h2>
      <p className="mt-2">A relevância de um anúncio para a sua busca considera:</p>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>se ele corresponde às palavras que você buscou;</li>
        <li>quão recentemente o anunciante confirmou que o imóvel continua disponível;</li>
        <li>se o anúncio está completo (fotos e vídeo).</li>
      </ul>
      <p className="mt-2">
        <strong>O plano do anunciante não entra no cálculo da relevância.</strong> Se você escolher ordenar por preço, área ou data,
        essa ordem vale dentro de cada faixa.
      </p>

      <h2 className="mt-10 text-xl font-semibold">3. Nenhum anúncio é escondido</h2>
      <p className="mt-2">
        A lista &quot;Todos os anúncios&quot; traz todos os imóveis ativos que batem com os seus filtros, de todos os planos, incluindo o gratuito
        e os anúncios diretos de proprietários. Um anúncio que já apareceu numa faixa paga não se repete logo abaixo na mesma página.
      </p>

      <h2 className="mt-10 text-xl font-semibold">4. Anúncios atualizados</h2>
      <p className="mt-2">
        O anunciante precisa confirmar a cada {RULES.confirmationDays} dias que o imóvel continua disponível. Sem confirmação, o anúncio
        é pausado automaticamente e sai da busca.
      </p>

      <h2 id="selo-de-preco" className="mt-10 scroll-mt-24 text-xl font-semibold">5. Selo de preço</h2>
      <p className="mt-2">
        Comparamos o preço por m² de cada imóvel com a mediana dos imóveis parecidos que estão no ar no mesmo bairro: mesma finalidade
        (venda ou aluguel), mesmo tipo e mesma faixa de quartos (até 1, 2, 3, 4 ou mais), sem contar o próprio imóvel.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Abaixo de {Math.round(RULES.priceBadge.belowRatio * 100)}% da mediana: &quot;abaixo da média&quot;.</li>
        <li>Entre {Math.round(RULES.priceBadge.belowRatio * 100)}% e {Math.round(RULES.priceBadge.aboveRatio * 100)}%: &quot;na média&quot;.</li>
        <li>Acima de {Math.round(RULES.priceBadge.aboveRatio * 100)}%: &quot;acima da média&quot;.</li>
      </ul>
      <p className="mt-2">
        Com menos de {RULES.priceBadge.minComparables} imóveis parecidos, não mostramos selo. A página do imóvel sempre diz quantos
        imóveis entraram na conta e qual é a mediana. O selo usa só os anúncios do site: não é avaliação do imóvel nem recomendação
        de compra ou investimento. O plano do anunciante não muda o selo.
      </p>

      <h2 id="nota-do-corretor" className="mt-10 scroll-mt-24 text-xl font-semibold">6. Nota do corretor</h2>
      <p className="mt-2">
        Só pode avaliar quem agendou uma visita pelo portal com identidade confirmada: depois de a visita acontecer, ou se o pedido
        ficou 48 horas sem resposta. Cada pessoa tem uma avaliação por corretor e pode editá-la. A média só aparece a partir de
        {" "}{VISIT_RULES.minReviewsToShowAverage} avaliações.
      </p>
      <p className="mt-2">
        O corretor pode responder publicamente e denunciar avaliações. A equipe remove só o que é ofensivo, falso ou não fala do
        atendimento; crítica verdadeira fica no ar. A nota não muda a ordem dos anúncios na busca e não pode ser comprada.
      </p>
    </article>
  );
}
