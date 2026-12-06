import { getCities, getNeighborhoods } from "@/lib/data/listings";
import { interpretSearch } from "@/lib/ai/search-intent";
import { intentToFilters, MAX_REQUEST_LENGTH, type SearchContext } from "@/lib/search/intent";
import { toSearchParams } from "@/lib/search/params";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { requestIpHash } from "@/lib/server/request";
import { AI_RULES } from "@/config/rules";
import { SITE } from "@/config/site";

/**
 * Busca com IA: recebe o texto (formulário POST), traduz em filtros e
 * redireciona para /busca com os filtros na URL. A IA roda uma vez por pedido;
 * voltar, paginar ou compartilhar o link não chama a IA de novo.
 */
export async function POST(request: Request) {
  const form = await request.formData();
  const text = String(form.get("pedido") ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_REQUEST_LENGTH);
  const cidade = String(form.get("cidade") ?? "");
  const back = (path: string) => Response.redirect(new URL(path, request.url), 303);

  const cities = await getCities();
  const defaultCity = cities.find((c) => c.slug === cidade)?.slug ?? SITE.defaultCitySlug;
  if (text.length < 3) return back(`/busca?cidade=${defaultCity}`);

  const hoods = await Promise.all(cities.map(async (c) => [c.slug, await getNeighborhoods(c.slug)] as const));
  const ctx: SearchContext = {
    cities: cities.map(({ slug, name, uf }) => ({ slug, name, uf })),
    neighborhoodsByCity: Object.fromEntries(hoods.map(([slug, list]) => [slug, list.map(({ slug, name }) => ({ slug, name }))])),
    defaultCity,
  };

  const useAi = await withinRateLimit(`busca-ia:${await requestIpHash()}`, 3600, AI_RULES.maxSearchesPerIpPerHour);
  const intent = await interpretSearch(text, ctx, useAi);
  const params = toSearchParams(intentToFilters(intent, text));
  if (intent.notSearchable.length) params.set("nao_verificavel", intent.notSearchable.join("|"));
  return back(`/busca?${params.toString()}`);
}
