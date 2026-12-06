import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { favoriteIds, getCities, getNeighborhoods, searchPage } from "@/lib/data/listings";
import { locationSummary, type LocationRow } from "@/lib/data/locations";
import { parseSearchParams, toSearchParams } from "@/lib/search/params";
import { ListingCard } from "@/components/listing/ListingCard";
import { JsonLd } from "./JsonLd";
import { formatBRL, plural } from "@/lib/format";
import { listingUrl, locationUrl } from "@/lib/urls";
import { SITE } from "@/config/site";

/**
 * Páginas de cidade e bairro para buscadores: /venda/sao-paulo, /aluguel/sao-paulo/pinheiros.
 * O texto é montado só com números reais do banco (quantidade, preço mediano, m² mediano).
 * A ordem dos anúncios é a mesma da busca, com as faixas pagas identificadas.
 */

type Purpose = "sale" | "rent";
type Args = { purpose: Purpose; citySlug: string; neighborhoodSlug?: string; page?: number };

const WORD = { sale: "à venda", rent: "para alugar" } as const;
const OTHER: Record<Purpose, Purpose> = { sale: "rent", rent: "sale" };

async function load({ purpose, citySlug, neighborhoodSlug }: Args) {
  const city = (await getCities()).find((c) => c.slug === citySlug);
  if (!city) return null;
  const hood = neighborhoodSlug ? (await getNeighborhoods(citySlug)).find((n) => n.slug === neighborhoodSlug) : undefined;
  if (neighborhoodSlug && !hood) return null;
  const [rows, otherRows] = await Promise.all([locationSummary(citySlug, purpose), locationSummary(citySlug, OTHER[purpose])]);
  const pick = (list: LocationRow[]) => list.find((r) => (hood ? r.neighborhood_slug === hood.slug : r.neighborhood_slug === null));
  const empty: LocationRow = { neighborhood_slug: hood?.slug ?? null, neighborhood_name: hood?.name ?? null, total: 0, apartments: 0, houses: 0, median_price_cents: null, median_apartment_ppm2: null, apartment_sample: 0, updated_at: null };
  return {
    city,
    hood,
    place: hood ? `${hood.name}, ${city.name}` : `${city.name} - ${city.uf}`,
    stats: pick(rows) ?? empty,
    otherTotal: pick(otherRows)?.total ?? 0,
    neighborhoods: rows.filter((r) => r.neighborhood_slug),
  };
}

export async function locationMetadata(args: Args): Promise<Metadata> {
  const d = await load(args);
  if (!d) return {};
  const { stats, place } = d;
  const title = `Imóveis ${WORD[args.purpose]} em ${place}`;
  const parts = [
    `${plural(stats.total, "imóvel", "imóveis")} ${WORD[args.purpose]} em ${place}, de corretores com CRECI conferido e de proprietários.`,
    stats.median_price_cents ? `Preço mediano: ${formatBRL(stats.median_price_cents)}${args.purpose === "rent" ? "/mês" : ""}.` : null,
    stats.median_apartment_ppm2 ? `m² dos apartamentos: ${formatBRL(stats.median_apartment_ppm2 * 100)}.` : null,
  ];
  const canonical = locationUrl(args.purpose, args.citySlug, args.neighborhoodSlug) + (args.page && args.page > 1 ? `?pagina=${args.page}` : "");
  return {
    title: stats.total ? `${title}: ${plural(stats.total, "anúncio", "anúncios")}` : title,
    description: parts.filter(Boolean).join(" "),
    alternates: { canonical },
    // Página sem anúncios não vai para o índice (conteúdo vazio)
    robots: stats.total === 0 ? { index: false, follow: true } : undefined,
    openGraph: { title, url: canonical, type: "website" },
  };
}

export async function LocationPage(args: Args) {
  const d = await load(args);
  if (!d) notFound();
  const { city, hood, place, stats, otherTotal, neighborhoods } = d;
  const filters = parseSearchParams({
    cidade: city.slug,
    bairro: hood?.slug,
    finalidade: args.purpose === "rent" ? "aluguel" : "venda",
    pagina: String(args.page ?? 1),
  });
  const [result, favs] = await Promise.all([searchPage(filters), favoriteIds()]);
  if (args.page && args.page > 1 && args.page > result.pages) notFound();
  const items = result.sections.flatMap((s) => s.items);
  const here = locationUrl(args.purpose, city.slug, hood?.slug);
  const searchHref = `/busca?${toSearchParams({ ...filters, page: 1 }).toString()}`;
  const pageHref = (p: number) => (p > 1 ? `${here}?pagina=${p}` : here);
  const rentSuffix = args.purpose === "rent" ? "/mês" : "";
  const updated = stats.updated_at ? new Date(stats.updated_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;

  const crumbs = [
    { name: "Início", url: "/" },
    { name: `Imóveis ${WORD[args.purpose]} em ${city.name}`, url: locationUrl(args.purpose, city.slug) },
    ...(hood ? [{ name: hood.name, url: here }] : []),
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${SITE.url}${c.url}` })),
          },
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `Imóveis ${WORD[args.purpose]} em ${place}`,
            numberOfItems: stats.total,
            itemListElement: items.map((l, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE.url}${listingUrl(l)}` })),
          },
        ]}
      />
      <nav aria-label="Você está em" className="text-sm text-muted">
        <ol className="flex flex-wrap gap-1">
          {crumbs.map((c, i) => (
            <li key={c.url} className="flex gap-1">
              {i > 0 && <span aria-hidden>›</span>}
              {i < crumbs.length - 1 ? <Link href={c.url} className="underline">{c.name}</Link> : <span aria-current="page">{c.name}</span>}
            </li>
          ))}
        </ol>
      </nav>

      <h1 className="mt-3 text-3xl font-semibold sm:text-4xl">Imóveis {WORD[args.purpose]} em {hood ? hood.name : city.name}</h1>
      <p className="mt-2 max-w-3xl text-muted">
        {stats.total === 0
          ? `No momento não há imóveis ${WORD[args.purpose]} anunciados em ${place}.`
          : `${plural(stats.total, "imóvel", "imóveis")} ${WORD[args.purpose]} em ${place} (${[stats.apartments && plural(stats.apartments, "apartamento", "apartamentos"), stats.houses && plural(stats.houses, "casa", "casas")].filter(Boolean).join(" e ") || "outros tipos"}), de corretores com CRECI conferido e de proprietários. Anúncio que não é confirmado em 30 dias sai do ar.`}
      </p>

      {stats.total > 0 && (
        <dl className="mt-6 grid gap-3 sm:grid-cols-3" data-testid="location-stats">
          <div className="rounded-xl border border-line p-4">
            <dt className="text-sm text-muted">Anúncios ativos</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{stats.total.toLocaleString("pt-BR")}</dd>
          </div>
          <div className="rounded-xl border border-line p-4">
            <dt className="text-sm text-muted">Preço mediano anunciado</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{stats.median_price_cents ? `${formatBRL(stats.median_price_cents)}${rentSuffix}` : "-"}</dd>
          </div>
          <div className="rounded-xl border border-line p-4">
            <dt className="text-sm text-muted">m² mediano dos apartamentos</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{stats.median_apartment_ppm2 ? `${formatBRL(stats.median_apartment_ppm2 * 100)}${rentSuffix}` : "-"}</dd>
            <dd className="mt-1 text-xs text-muted">
              {stats.median_apartment_ppm2 ? `Com base em ${plural(stats.apartment_sample, "anúncio", "anúncios")}` : "Precisa de 5 apartamentos anunciados"}
            </dd>
          </div>
        </dl>
      )}
      {updated && <p className="mt-2 text-xs text-muted">Números dos anúncios ativos, calculados na hora. Última confirmação de anúncio em {updated}. Preço anunciado não é preço de venda.</p>}

      {items.length > 0 && (
        <section className="mt-8" aria-labelledby="anuncios">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="anuncios" className="text-xl font-semibold">Anúncios</h2>
            <Link href={searchHref} className="text-sm font-semibold text-brand-700 underline">Filtrar e ver no mapa</Link>
          </div>
          <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((l, i) => (
              <ListingCard key={l.id} listing={l} favorite={favs.has(l.id)} priority={i < 3} />
            ))}
          </div>
          {result.pages > 1 && (
            <nav aria-label="Paginação" className="mt-8 flex items-center justify-center gap-2">
              {result.page > 1 && <Link href={pageHref(result.page - 1)} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-surface">Anterior</Link>}
              <span className="px-3 text-sm text-muted">Página {result.page} de {result.pages}</span>
              {result.page < result.pages && <Link href={pageHref(result.page + 1)} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-surface">Próxima</Link>}
            </nav>
          )}
        </section>
      )}

      {otherTotal > 0 && (
        <p className="mt-8">
          <Link href={locationUrl(OTHER[args.purpose], city.slug, hood?.slug)} className="font-semibold text-brand-700 underline">
            {plural(otherTotal, "imóvel", "imóveis")} {WORD[OTHER[args.purpose]]} em {hood ? hood.name : city.name}
          </Link>
        </p>
      )}

      {neighborhoods.length > 0 && (
        <section className="mt-10" aria-labelledby="bairros">
          <h2 id="bairros" className="text-xl font-semibold">{hood ? "Outros bairros" : "Bairros"} de {city.name} com imóveis {WORD[args.purpose]}</h2>
          <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {neighborhoods
              .filter((n) => n.neighborhood_slug !== hood?.slug)
              .map((n) => (
                <li key={n.neighborhood_slug}>
                  <Link href={locationUrl(args.purpose, city.slug, n.neighborhood_slug)} className="underline">{n.neighborhood_name}</Link>{" "}
                  <span className="text-muted">({n.total})</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function pageFromSearch(raw: Record<string, string | string[] | undefined>): number {
  const v = Number(Array.isArray(raw.pagina) ? raw.pagina[0] : raw.pagina);
  return Number.isInteger(v) && v > 1 && v <= 500 ? v : 1;
}
