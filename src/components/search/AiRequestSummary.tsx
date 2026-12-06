import Link from "next/link";
import { toSearchParams, type SearchFilters } from "@/lib/search/params";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { formatArea, formatBRL, formatBRLShort, plural } from "@/lib/format";
import { IconInfo } from "@/components/ui/icons";
import { AiSearchForm } from "./AiSearchForm";

type Chip = { label: string; remove?: Partial<SearchFilters> };

/**
 * Busca com IA: mostra o pedido, o que entendemos (cada filtro pode ser removido),
 * as preferências que só ordenam e o que não dá para conferir num anúncio.
 */
export function AiRequestSummary({
  filters: f,
  cityName,
  neighborhoodNames,
  notSearchable,
}: {
  filters: SearchFilters;
  cityName: string;
  neighborhoodNames: Record<string, string>;
  notSearchable: string[];
}) {
  const money = (reais: number) => (f.purpose === "rent" ? formatBRL(reais * 100) : formatBRLShort(reais * 100));
  const chips: Chip[] = [
    { label: f.purpose === "rent" ? "Alugar" : "Comprar" },
    { label: cityName },
    ...f.neighborhoods.map((n) => ({ label: neighborhoodNames[n] ?? n, remove: { neighborhoods: f.neighborhoods.filter((x) => x !== n) } })),
    ...f.types.map((t) => ({ label: PROPERTY_TYPE_LABEL[t], remove: { types: f.types.filter((x) => x !== t) } })),
  ];
  if (f.priceMin != null || f.priceMax != null) {
    const label =
      f.priceMin != null && f.priceMax != null
        ? `De ${money(f.priceMin)} a ${money(f.priceMax)}`
        : f.priceMax != null
          ? `Até ${money(f.priceMax)}`
          : `A partir de ${money(f.priceMin!)}`;
    chips.push({ label, remove: { priceMin: undefined, priceMax: undefined } });
  }
  if (f.bedroomsMin) chips.push({ label: `${plural(f.bedroomsMin, "quarto", "quartos")} ou mais`, remove: { bedroomsMin: undefined } });
  if (f.bathroomsMin) chips.push({ label: `${plural(f.bathroomsMin, "banheiro", "banheiros")} ou mais`, remove: { bathroomsMin: undefined } });
  if (f.parkingMin) chips.push({ label: `${plural(f.parkingMin, "vaga", "vagas")} ou mais`, remove: { parkingMin: undefined } });
  if (f.areaMin != null) chips.push({ label: `A partir de ${formatArea(f.areaMin)}`, remove: { areaMin: undefined } });
  if (f.areaMax != null) chips.push({ label: `Até ${formatArea(f.areaMax)}`, remove: { areaMax: undefined } });
  if (f.advertiserKind) chips.push({ label: f.advertiserKind === "owner" ? "Direto com o proprietário" : "Só corretores", remove: { advertiserKind: undefined } });
  for (const a of f.amenities) chips.push({ label: `Com ${a.toLowerCase()}`, remove: { amenities: f.amenities.filter((x) => x !== a) } });
  if (f.q) chips.push({ label: `Texto: ${f.q}`, remove: { q: undefined } });

  const href = (change: Partial<SearchFilters>) => `/busca?${toSearchParams({ ...f, ...change, page: 1 }).toString()}`;

  return (
    <section aria-labelledby="pedido-ia" className="mb-6 rounded-xl border border-line bg-white p-4 sm:p-5">
      <h2 id="pedido-ia" className="font-sans text-sm font-medium text-muted">Você pediu</h2>
      <p className="mt-1 font-display text-lg leading-snug text-ink">“{f.request}”</p>

      <h3 className="mt-4 text-sm font-medium">Entendemos assim</h3>
      <ul className="mt-2 flex flex-wrap gap-2" aria-label="Filtros aplicados">
        {chips.map((c) => (
          <li key={c.label}>
            {c.remove ? (
              <Link
                href={href(c.remove)}
                className="inline-flex items-center gap-1.5 rounded-md bg-brand-50 py-1 pl-2.5 pr-2 text-sm text-brand-900 hover:bg-brand-100"
                aria-label={`Remover filtro: ${c.label}`}
              >
                {c.label} <span aria-hidden className="text-brand-700">×</span>
              </Link>
            ) : (
              <span className="inline-flex rounded-md bg-surface px-2.5 py-1 text-sm text-ink">{c.label}</span>
            )}
          </li>
        ))}
      </ul>

      {f.prefs.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-medium">
            Preferências <span className="font-normal text-muted">(não tiram nenhum imóvel da lista: os que mencionam aparecem antes)</span>
          </h3>
          <ul className="mt-2 flex flex-wrap gap-2" aria-label="Preferências">
            {f.prefs.map((p) => (
              <li key={p}>
                <Link
                  href={href({ prefs: f.prefs.filter((x) => x !== p) })}
                  className="inline-flex items-center gap-1.5 rounded-md border border-line py-1 pl-2.5 pr-2 text-sm hover:bg-surface"
                  aria-label={`Remover preferência: ${p}`}
                >
                  {p} <span aria-hidden className="text-muted">×</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {notSearchable.length > 0 && (
        <p className="mt-4 flex gap-2 text-sm text-muted">
          <IconInfo size={16} className="mt-0.5 shrink-0" />
          <span>Não dá para conferir pelo anúncio: {notSearchable.join("; ")}. Vale perguntar ao anunciante.</span>
        </p>
      )}

      <details className="mt-4 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-medium text-brand-700">Refazer o pedido</summary>
        <div className="mt-3">
          <AiSearchForm city={f.city} defaultValue={f.request} compact />
        </div>
      </details>
    </section>
  );
}
