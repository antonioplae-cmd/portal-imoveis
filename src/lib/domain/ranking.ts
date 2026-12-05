import type { ListingCard } from "./types";

/**
 * Monta uma página de resultados com as faixas identificadas.
 *
 * Regras (ver /como-ordenamos):
 *  - "Topo" e "Destaque" aparecem no alto, com rótulo, limitados por página.
 *  - Dentro de cada faixa a ordem segue a relevância para a busca
 *    (ou a ordenação escolhida pelo usuário, que já vem aplicada em `organic`).
 *  - A lista geral contém todos os anúncios que batem com os filtros,
 *    de todos os planos. Um anúncio que já aparece numa faixa nesta página
 *    não é repetido logo abaixo, mas continua existindo na lista geral das
 *    outras páginas: nada é escondido.
 */
export type ResultSection = {
  band: "topo" | "destaque" | "standard";
  label: string;
  items: ListingCard[];
};

export type AssembleInput = {
  topo: ListingCard[];
  destaque: ListingCard[];
  organic: ListingCard[];
  limits: { topo: number; destaque: number };
};

const byRelevance = (a: ListingCard, b: ListingCard) =>
  (b.relevance ?? 0) - (a.relevance ?? 0) || a.id.localeCompare(b.id);

export function assembleResults({ topo, destaque, organic, limits }: AssembleInput): ResultSection[] {
  const shown = new Set<string>();

  const take = (items: ListingCard[], limit: number, band: ListingCard["active_boost"]) => {
    const out: ListingCard[] = [];
    for (const item of [...items].sort(byRelevance)) {
      if (out.length >= limit) break;
      if (item.active_boost !== band || shown.has(item.id)) continue;
      shown.add(item.id);
      out.push(item);
    }
    return out;
  };

  const topoItems = take(topo, limits.topo, "topo");
  const destaqueItems = take(destaque, limits.destaque, "destaque");
  const rest = organic.filter((item) => !shown.has(item.id));

  const sections: ResultSection[] = [];
  if (topoItems.length) sections.push({ band: "topo", label: "Topo", items: topoItems });
  if (destaqueItems.length) sections.push({ band: "destaque", label: "Destaque", items: destaqueItems });
  if (rest.length) {
    sections.push({
      band: "standard",
      label: sections.length ? "Todos os anúncios" : "Anúncios",
      items: rest,
    });
  }
  return sections;
}

export function totalPages(totalCount: number, pageSize: number): number {
  return Math.max(1, Math.ceil(totalCount / pageSize));
}
