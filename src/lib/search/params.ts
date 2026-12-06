import { z } from "zod";
import type { PropertyType } from "@/lib/domain/types";
import { SITE } from "@/config/site";
import { AMENITY_BY_SLUG, amenitySlug } from "@/lib/domain/listing";

/**
 * Filtros da busca, lidos da URL (/busca?finalidade=venda&tipo=apartamento...).
 * Os nomes na URL são em português; os valores enviados ao banco são os do esquema.
 */

export const SORTS = {
  relevancia: "relevance",
  "menor-preco": "price_asc",
  "maior-preco": "price_desc",
  recentes: "recent",
  "maior-area": "area_desc",
} as const;
export type SortKey = keyof typeof SORTS;

export const SORT_LABEL: Record<SortKey, string> = {
  relevancia: "Mais relevantes",
  "menor-preco": "Menor preço",
  "maior-preco": "Maior preço",
  recentes: "Mais recentes",
  "maior-area": "Maior área",
};

export const TYPE_PARAM: Record<string, PropertyType> = {
  apartamento: "apartment",
  casa: "house",
  "casa-condominio": "condo_house",
  studio: "studio",
  cobertura: "penthouse",
  terreno: "land",
  comercial: "commercial",
  chacara: "farm",
};

export type SearchFilters = {
  city: string;
  neighborhoods: string[];
  purpose: "sale" | "rent";
  types: PropertyType[];
  priceMin?: number; // reais
  priceMax?: number;
  bedroomsMin?: number;
  bathroomsMin?: number;
  parkingMin?: number;
  areaMin?: number;
  areaMax?: number;
  advertiserKind?: "broker" | "owner";
  q?: string;
  /** Comodidades exigidas (nomes como cadastrados nos anúncios) */
  amenities: string[];
  /** Preferências da busca com IA: só ordenam, não excluem anúncios */
  prefs: string[];
  /** Texto original da busca com IA, só para mostrar na tela */
  request?: string;
  bbox?: [number, number, number, number];
  sort: SortKey;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const all = (v: string | string[] | undefined): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).flatMap((s) => s.split(",")).map((s) => s.trim()).filter(Boolean);

const positiveInt = z.coerce.number().int().min(0).max(1_000_000_000);
const slug = z.string().regex(/^[a-z0-9-]{1,60}$/);

function optNumber(v: string | undefined, max = 1_000_000_000): number | undefined {
  if (v == null || v === "" || v.includes("-")) return undefined;
  const parsed = positiveInt.safeParse(v.replace(/\D/g, ""));
  return parsed.success && parsed.data <= max ? parsed.data : undefined;
}

export function parseSearchParams(raw: RawParams): SearchFilters {
  const purpose = first(raw.finalidade) === "aluguel" ? "rent" : "sale";
  const city = slug.safeParse(first(raw.cidade)).success ? first(raw.cidade)! : SITE.defaultCitySlug;
  const neighborhoods = all(raw.bairro).filter((s) => slug.safeParse(s).success).slice(0, 20);
  const types = all(raw.tipo)
    .map((t) => TYPE_PARAM[t])
    .filter((t): t is PropertyType => Boolean(t));
  const sortRaw = first(raw.ordem);
  const sort: SortKey = sortRaw && sortRaw in SORTS ? (sortRaw as SortKey) : "relevancia";
  const page = Math.min(Math.max(optNumber(first(raw.pagina)) ?? 1, 1), 500);

  let bbox: SearchFilters["bbox"];
  const bboxRaw = first(raw.area)?.split(",").map(Number);
  if (
    bboxRaw &&
    bboxRaw.length === 4 &&
    bboxRaw.every((n) => Number.isFinite(n)) &&
    bboxRaw[0] < bboxRaw[2] &&
    bboxRaw[1] < bboxRaw[3] &&
    Math.abs(bboxRaw[0]) <= 180 &&
    Math.abs(bboxRaw[2]) <= 180 &&
    Math.abs(bboxRaw[1]) <= 90 &&
    Math.abs(bboxRaw[3]) <= 90
  ) {
    bbox = bboxRaw as [number, number, number, number];
  }

  const amenities = [...new Set(all(raw.comodidades).map((a) => AMENITY_BY_SLUG[a]).filter(Boolean))];
  const prefs = [...new Set(all(raw.prefs).map(cleanPref).filter(Boolean))].slice(0, 6);
  const request = first(raw.pedido)?.replace(/\s+/g, " ").trim().slice(0, 300) || undefined;

  const anunciante = first(raw.anunciante);
  const q = first(raw.q)?.trim().slice(0, 100);

  let priceMin = optNumber(first(raw.preco_min));
  let priceMax = optNumber(first(raw.preco_max));
  if (priceMin != null && priceMax != null && priceMin > priceMax) [priceMin, priceMax] = [priceMax, priceMin];
  let areaMin = optNumber(first(raw.area_min), 1_000_000);
  let areaMax = optNumber(first(raw.area_max), 1_000_000);
  if (areaMin != null && areaMax != null && areaMin > areaMax) [areaMin, areaMax] = [areaMax, areaMin];

  return {
    city,
    neighborhoods,
    purpose,
    types: [...new Set(types)],
    priceMin,
    priceMax,
    bedroomsMin: optNumber(first(raw.quartos), 10),
    bathroomsMin: optNumber(first(raw.banheiros), 10),
    parkingMin: optNumber(first(raw.vagas), 10),
    areaMin,
    areaMax,
    advertiserKind: anunciante === "corretor" ? "broker" : anunciante === "proprietario" ? "owner" : undefined,
    q: q || undefined,
    amenities,
    prefs,
    request,
    bbox,
    sort,
    page,
  };
}

/** Preferência: palavras curtas, sem vírgula (a vírgula separa itens na URL) */
export function cleanPref(v: string): string {
  return v.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 40);
}

/** Filtros no formato da função search_candidates do banco (preços em centavos) */
export function toDbFilters(f: SearchFilters, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {
    city: f.city,
    purpose: f.purpose,
    ...extra,
  };
  if (f.neighborhoods.length) out.neighborhoods = f.neighborhoods;
  if (f.types.length) out.types = f.types;
  if (f.priceMin != null) out.price_min = f.priceMin * 100;
  if (f.priceMax != null) out.price_max = f.priceMax * 100;
  if (f.bedroomsMin) out.bedrooms_min = f.bedroomsMin;
  if (f.bathroomsMin) out.bathrooms_min = f.bathroomsMin;
  if (f.parkingMin) out.parking_min = f.parkingMin;
  if (f.areaMin != null) out.area_min = f.areaMin;
  if (f.areaMax != null) out.area_max = f.areaMax;
  if (f.advertiserKind) out.advertiser_kind = f.advertiserKind;
  if (f.q) out.q = f.q;
  if (f.amenities?.length) out.amenities = f.amenities;
  if (f.prefs?.length) out.prefs = f.prefs;
  if (f.bbox) out.bbox = f.bbox;
  return out;
}

/** Gera a query string de volta (para links de paginação, ordenação etc.) */
export function toSearchParams(f: Partial<SearchFilters>): URLSearchParams {
  const p = new URLSearchParams();
  if (f.city) p.set("cidade", f.city);
  if (f.purpose) p.set("finalidade", f.purpose === "rent" ? "aluguel" : "venda");
  if (f.neighborhoods?.length) p.set("bairro", f.neighborhoods.join(","));
  if (f.types?.length) {
    const reverse = Object.fromEntries(Object.entries(TYPE_PARAM).map(([k, v]) => [v, k]));
    p.set("tipo", f.types.map((t) => reverse[t]).join(","));
  }
  if (f.priceMin != null) p.set("preco_min", String(f.priceMin));
  if (f.priceMax != null) p.set("preco_max", String(f.priceMax));
  if (f.bedroomsMin) p.set("quartos", String(f.bedroomsMin));
  if (f.bathroomsMin) p.set("banheiros", String(f.bathroomsMin));
  if (f.parkingMin) p.set("vagas", String(f.parkingMin));
  if (f.areaMin != null) p.set("area_min", String(f.areaMin));
  if (f.areaMax != null) p.set("area_max", String(f.areaMax));
  if (f.advertiserKind) p.set("anunciante", f.advertiserKind === "broker" ? "corretor" : "proprietario");
  if (f.q) p.set("q", f.q);
  if (f.amenities?.length) p.set("comodidades", f.amenities.map(amenitySlug).join(","));
  if (f.prefs?.length) p.set("prefs", f.prefs.join(","));
  if (f.request) p.set("pedido", f.request);
  if (f.bbox) p.set("area", f.bbox.map((n) => n.toFixed(5)).join(","));
  if (f.sort && f.sort !== "relevancia") p.set("ordem", f.sort);
  if (f.page && f.page > 1) p.set("pagina", String(f.page));
  return p;
}
