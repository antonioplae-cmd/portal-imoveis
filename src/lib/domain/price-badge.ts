import { RULES } from "@/config/rules";

/**
 * Selo de preço: o preço por m² do anúncio comparado com a mediana dos
 * imóveis parecidos do bairro (mesma finalidade, tipo e faixa de quartos,
 * sem contar o próprio anúncio). Com menos de 5 comparáveis, não há selo.
 */
export type PriceBadgeKind = "below" | "average" | "above";

export type PriceBadge = {
  kind: PriceBadgeKind;
  label: string;
  /** Diferença para a mediana, em %: negativo = mais barato */
  diffPct: number;
  comparables: number;
  medianPerM2: number;
};

export const PRICE_BADGE_LABEL: Record<PriceBadgeKind, string> = {
  below: "Abaixo da média",
  average: "Na média",
  above: "Acima da média",
};

type Rules = { minComparables: number; belowRatio: number; aboveRatio: number };

export function priceBadge(
  input: { ratio: number | null | undefined; comparables: number | null | undefined; medianPerM2: number | null | undefined },
  rules: Rules = RULES.priceBadge,
): PriceBadge | null {
  const { ratio, comparables, medianPerM2 } = input;
  if (ratio == null || comparables == null || medianPerM2 == null) return null;
  if (comparables < rules.minComparables || !Number.isFinite(ratio) || ratio <= 0) return null;
  const kind: PriceBadgeKind = ratio < rules.belowRatio ? "below" : ratio > rules.aboveRatio ? "above" : "average";
  return {
    kind,
    label: PRICE_BADGE_LABEL[kind],
    diffPct: Math.round((ratio - 1) * 1000) / 10,
    comparables,
    medianPerM2: Number(medianPerM2),
  };
}

/** Faixa de quartos usada nos comparáveis (igual à função bedroom_bucket do banco) */
export function bedroomBucket(bedrooms: number): "0-1" | "2" | "3" | "4+" {
  if (bedrooms <= 1) return "0-1";
  if (bedrooms === 2) return "2";
  if (bedrooms === 3) return "3";
  return "4+";
}

export function bucketLabel(bedrooms: number): string {
  const b = bedroomBucket(bedrooms);
  return b === "0-1" ? "até 1 quarto" : b === "4+" ? "4 quartos ou mais" : `${b} quartos`;
}

/** Faixa estimada de preço para o imóvel: p25 a p75 do preço por m² dos comparáveis × área */
export function estimatedRange(areaM2: number, p25PerM2: number | null, p75PerM2: number | null): [number, number] | null {
  if (p25PerM2 == null || p75PerM2 == null || !(areaM2 > 0)) return null;
  return [Math.round(p25PerM2 * areaM2), Math.round(p75PerM2 * areaM2)];
}
