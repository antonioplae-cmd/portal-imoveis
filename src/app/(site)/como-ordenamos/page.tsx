import type { Metadata } from "next";
import { RULES } from "@/config/rules";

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
    </article>
  );
}
