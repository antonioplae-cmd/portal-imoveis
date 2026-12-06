import Link from "next/link";
import { priceBadge, bucketLabel, type PriceBadge as Badge } from "@/lib/domain/price-badge";
import { PROPERTY_TYPE_LABEL, type ListingCard } from "@/lib/domain/types";
import { formatBRL } from "@/lib/format";
import { RULES } from "@/config/rules";

export function badgeFor(l: Pick<ListingCard, "price_ratio" | "price_comparables" | "price_median_m2">): Badge | null {
  return priceBadge({ ratio: l.price_ratio != null ? Number(l.price_ratio) : null, comparables: l.price_comparables, medianPerM2: l.price_median_m2 != null ? Number(l.price_median_m2) : null });
}

const TONE: Record<Badge["kind"], string> = {
  below: "bg-brand-50 text-brand-800",
  average: "bg-surface text-ink",
  above: "bg-surface text-ink",
};

/** Versão curta, no cartão */
export function PriceBadgeChip({ listing }: { listing: ListingCard }) {
  const b = badgeFor(listing);
  if (!b) return null;
  return (
    <span
      className={`-mt-1 inline-flex items-center self-start rounded px-1.5 py-0.5 text-xs font-medium ${TONE[b.kind]}`}
      data-price-badge={b.kind}
      title={`Preço por m² comparado com ${b.comparables} imóveis parecidos do bairro`}
    >
      {b.label} do bairro
    </span>
  );
}

const pct = (n: number) => `${Math.abs(n).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** Versão completa, na página do imóvel: sempre com a base do cálculo */
export function PriceBadgeExplainer({ listing: l }: { listing: ListingCard }) {
  const b = badgeFor(l);
  const what = `${PROPERTY_TYPE_LABEL[l.property_type].toLowerCase()}s de ${bucketLabel(l.bedrooms)} ${l.purpose === "rent" ? "para alugar" : "à venda"} em ${l.neighborhood_name}`;

  if (!b) {
    return (
      <div className="mt-4 rounded-lg bg-surface p-3 text-xs text-muted" data-price-badge="none">
        Ainda não há imóveis parecidos suficientes no bairro para comparar o preço (precisamos de pelo menos {RULES.priceBadge.minComparables}: {what}).
      </div>
    );
  }

  return (
    <div className={`mt-4 rounded-lg p-3 text-sm ${b.kind === "below" ? "bg-brand-50" : "bg-surface"}`} data-price-badge={b.kind}>
      <p className="font-medium text-ink">
        {b.label} do bairro
        {b.kind !== "average" && (
          <span className="font-normal text-muted"> · {pct(b.diffPct)} {b.diffPct < 0 ? "abaixo" : "acima"} da mediana</span>
        )}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Comparado com {b.comparables} {what}, sem contar este. Mediana: {formatBRL(Math.round(b.medianPerM2 * 100))}/m²; este:{" "}
        {formatBRL(Math.round(l.price_per_m2 * 100))}/m². <Link href="/como-ordenamos#selo-de-preco" className="underline">Como calculamos</Link>
      </p>
    </div>
  );
}
