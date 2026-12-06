import type { Metadata } from "next";
import Link from "next/link";
import { favoriteIds, getCities, getNeighborhoods, prefMatches, searchPage } from "@/lib/data/listings";
import { AiRequestSummary } from "@/components/search/AiRequestSummary";
import { parseSearchParams, toSearchParams } from "@/lib/search/params";
import { ListingCard } from "@/components/listing/ListingCard";
import { SearchFilters } from "@/components/search/SearchFilters";
import { SearchView } from "@/components/search/SearchView";
import { IconBell, IconInfo } from "@/components/ui/icons";
import { saveSearch } from "@/app/(site)/conta/alertas/actions";
import type { MapItem } from "@/components/map/SearchMap";
import { listingUrl } from "@/lib/urls";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";

export async function generateMetadata({ searchParams }: PageProps<"/busca">): Promise<Metadata> {
  const f = parseSearchParams(await searchParams);
  const cities = await getCities();
  const city = cities.find((c) => c.slug === f.city);
  const what = f.types.length === 1 ? `${PROPERTY_TYPE_LABEL[f.types[0]]}s` : "Imóveis";
  return {
    title: `${what} ${f.purpose === "rent" ? "para alugar" : "à venda"} em ${city?.name ?? "sua cidade"}`,
    robots: { index: false, follow: true },
  };
}

const BAND_HELP: Record<string, string> = {
  topo: "Anúncios pagos na faixa Topo. Mudam a cada página, em rodízio.",
  destaque: "Anúncios pagos na faixa Destaque. Mudam a cada página, em rodízio.",
  standard: "Todos os anúncios que batem com a sua busca, de todos os planos, ordenados por relevância.",
};

export default async function SearchPage({ searchParams }: PageProps<"/busca">) {
  const raw = await searchParams;
  const filters = parseSearchParams(raw);
  const cities = await getCities();
  const city = cities.find((c) => c.slug === filters.city) ?? cities[0];
  const [result, neighborhoods, favs] = await Promise.all([searchPage(filters), getNeighborhoods(city.slug), favoriteIds()]);
  const matches = await prefMatches(result.mapItems.map((l) => l.id), filters.prefs);
  const prefsFor = (id: string) => {
    if (!filters.prefs.length) return undefined;
    const met = matches.get(id) ?? [];
    return { met: filters.prefs.filter((p) => met.includes(p)), missing: filters.prefs.filter((p) => !met.includes(p)) };
  };
  const notSearchableRaw = Array.isArray(raw.nao_verificavel) ? raw.nao_verificavel[0] : raw.nao_verificavel;
  const notSearchable = (notSearchableRaw ?? "").split("|").map((s) => s.trim().slice(0, 80)).filter(Boolean).slice(0, 4);

  const mapItems: MapItem[] = result.mapItems.map((l) => ({
    id: l.id,
    lat: l.lat,
    lng: l.lng,
    price_cents: l.price_cents,
    purpose: l.purpose,
    band: l.active_boost,
    title: l.title,
    href: listingUrl(l),
    approximate: !l.show_exact_address,
  }));

  const pageHref = (page: number) => `/busca?${toSearchParams({ ...filters, page }).toString()}`;
  const purposeLabel = filters.purpose === "rent" ? "para alugar" : "à venda";

  const list = (
    <div className="px-4 py-5 lg:pr-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold">
          {result.total.toLocaleString("pt-BR")} {result.total === 1 ? "imóvel" : "imóveis"} {purposeLabel} em {city.name}
        </h1>
        <div className="flex items-center gap-4">
          <form action={saveSearch}>
            <input type="hidden" name="query" value={toSearchParams({ ...filters, page: 1 }).toString()} />
            <button className="flex items-center gap-1 text-sm font-medium text-brand-700 underline underline-offset-4">
              <IconBell size={16} /> Salvar busca
            </button>
          </form>
          <Link href="/como-ordenamos" className="flex items-center gap-1 text-sm text-muted underline">
            <IconInfo size={16} /> Como ordenamos
          </Link>
        </div>
      </div>

      {filters.request && (
        <div className="mt-4">
          <AiRequestSummary
            filters={filters}
            cityName={city.name}
            neighborhoodNames={Object.fromEntries(neighborhoods.map((n) => [n.slug, n.name]))}
            notSearchable={notSearchable}
          />
        </div>
      )}

      {result.total === 0 && (
        <div className="mt-8 rounded-xl border border-dashed border-line p-8 text-center">
          <p className="font-semibold">Nenhum imóvel encontrado com esses filtros.</p>
          <p className="mt-1 text-sm text-muted">Tente ampliar a faixa de preço, remover bairros ou buscar em outra área do mapa.</p>
        </div>
      )}

      {result.sections.map((section) => (
        <section key={section.band} className="mt-6" aria-labelledby={`faixa-${section.band}`}>
          <div className="mb-3 flex items-baseline gap-3">
            <h2 id={`faixa-${section.band}`} className="text-base font-semibold">{section.label}</h2>
            <p className="text-xs text-muted">{BAND_HELP[section.band]}</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {section.items.map((l, i) => (
              <ListingCard key={l.id} listing={l} favorite={favs.has(l.id)} priority={section.band !== "standard" && i < 2} showBand={section.band !== "standard"} prefs={prefsFor(l.id)} />
            ))}
          </div>
        </section>
      ))}

      {result.pages > 1 && (
        <nav aria-label="Paginação" className="mt-8 flex items-center justify-center gap-2">
          {result.page > 1 && (
            <Link href={pageHref(result.page - 1)} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-surface">Anterior</Link>
          )}
          <span className="px-3 text-sm text-muted">
            Página {result.page} de {result.pages}
          </span>
          {result.page < result.pages && (
            <Link href={pageHref(result.page + 1)} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-surface">Próxima</Link>
          )}
        </nav>
      )}
    </div>
  );

  return (
    <>
      <SearchFilters
        filters={filters}
        cities={cities.map(({ slug, name, uf }) => ({ slug, name, uf }))}
        neighborhoods={neighborhoods.map(({ slug, name }) => ({ slug, name }))}
      />
      <div className="mx-auto max-w-[1600px]">
        <SearchView list={list} mapItems={mapItems} center={[city.lat, city.lng]} zoom={city.default_zoom} bbox={filters.bbox} />
      </div>
    </>
  );
}
