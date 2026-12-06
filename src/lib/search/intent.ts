import type { PropertyType } from "@/lib/domain/types";
import { AMENITIES } from "@/lib/domain/listing";
import { cleanPref, type SearchFilters } from "./params";

/**
 * Busca com IA: o que entendemos do texto que a pessoa escreveu.
 * Este arquivo não chama a IA. Ele tem o formato comum, a validação
 * (a IA só pode devolver cidades, bairros, tipos e comodidades que existem)
 * e o leitor simples de palavras-chave, usado quando a IA não está disponível.
 */

export type SearchContext = {
  cities: { slug: string; name: string; uf: string }[];
  neighborhoodsByCity: Record<string, { slug: string; name: string }[]>;
  /** Cidade escolhida na tela, usada se o texto não disser outra */
  defaultCity: string;
};

export type SearchIntent = {
  purpose?: "sale" | "rent";
  city: string;
  neighborhoods: string[];
  types: PropertyType[];
  priceMin?: number;
  priceMax?: number;
  bedroomsMin?: number;
  bathroomsMin?: number;
  parkingMin?: number;
  areaMin?: number;
  areaMax?: number;
  advertiserKind?: "broker" | "owner";
  /** Comodidades exigidas: excluem anúncios sem elas */
  amenities: string[];
  /** Preferências: só ordenam */
  prefs: string[];
  /** Pedidos que o site não tem como conferir (mostrados como aviso) */
  notSearchable: string[];
  source: "ai" | "keywords";
};

export const PROPERTY_TYPES: PropertyType[] = ["apartment", "house", "condo_house", "studio", "penthouse", "land", "commercial", "farm"];
export const MAX_REQUEST_LENGTH = 300;

export type RawIntent = {
  purpose?: string | null;
  city?: string | null;
  neighborhoods?: string[] | null;
  types?: string[] | null;
  priceMin?: number | null;
  priceMax?: number | null;
  bedroomsMin?: number | null;
  bathroomsMin?: number | null;
  parkingMin?: number | null;
  areaMin?: number | null;
  areaMax?: number | null;
  advertiserKind?: string | null;
  amenities?: string[] | null;
  prefs?: string[] | null;
  notSearchable?: string[] | null;
};

const int = (v: number | null | undefined, min: number, max: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : undefined;

/** Confere tudo contra as listas do site e descarta o que não existe ou está fora de faixa */
export function sanitizeIntent(raw: RawIntent, ctx: SearchContext, source: SearchIntent["source"]): SearchIntent {
  const city = ctx.cities.some((c) => c.slug === raw.city) ? raw.city! : ctx.defaultCity;
  const hoodSlugs = new Set((ctx.neighborhoodsByCity[city] ?? []).map((n) => n.slug));
  const amenityNames = new Set<string>(AMENITIES);

  let priceMin = int(raw.priceMin, 1, 1_000_000_000);
  let priceMax = int(raw.priceMax, 1, 1_000_000_000);
  if (priceMin != null && priceMax != null && priceMin > priceMax) [priceMin, priceMax] = [priceMax, priceMin];
  let areaMin = int(raw.areaMin, 1, 1_000_000);
  let areaMax = int(raw.areaMax, 1, 1_000_000);
  if (areaMin != null && areaMax != null && areaMin > areaMax) [areaMin, areaMax] = [areaMax, areaMin];

  const amenities = [...new Set((raw.amenities ?? []).filter((a) => amenityNames.has(a)))];
  const prefs = [...new Set((raw.prefs ?? []).map(cleanPref).filter((p) => p.length >= 2))].slice(0, 6);

  return {
    purpose: raw.purpose === "rent" || raw.purpose === "sale" ? raw.purpose : undefined,
    city,
    neighborhoods: [...new Set((raw.neighborhoods ?? []).filter((n) => hoodSlugs.has(n)))].slice(0, 20),
    types: [...new Set((raw.types ?? []).filter((t): t is PropertyType => PROPERTY_TYPES.includes(t as PropertyType)))],
    priceMin,
    priceMax,
    bedroomsMin: int(raw.bedroomsMin, 1, 10),
    bathroomsMin: int(raw.bathroomsMin, 1, 10),
    parkingMin: int(raw.parkingMin, 1, 10),
    areaMin,
    areaMax,
    advertiserKind: raw.advertiserKind === "owner" || raw.advertiserKind === "broker" ? raw.advertiserKind : undefined,
    amenities,
    prefs,
    notSearchable: (raw.notSearchable ?? []).map((s) => s.replace(/\s+/g, " ").trim().slice(0, 80)).filter(Boolean).slice(0, 4),
    source,
  };
}

export function intentToFilters(intent: SearchIntent, request: string): SearchFilters {
  return {
    city: intent.city,
    neighborhoods: intent.neighborhoods,
    purpose: intent.purpose ?? "sale",
    types: intent.types,
    priceMin: intent.priceMin,
    priceMax: intent.priceMax,
    bedroomsMin: intent.bedroomsMin,
    bathroomsMin: intent.bathroomsMin,
    parkingMin: intent.parkingMin,
    areaMin: intent.areaMin,
    areaMax: intent.areaMax,
    advertiserKind: intent.advertiserKind,
    amenities: intent.amenities,
    prefs: intent.prefs,
    request: request.replace(/\s+/g, " ").trim().slice(0, MAX_REQUEST_LENGTH),
    sort: "relevancia",
    page: 1,
  };
}

// ---------------------------------------------------------------------
// Leitor de palavras-chave (sem IA)
// ---------------------------------------------------------------------

export const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasWord = (text: string, phrase: string) => new RegExp(`(^|[^a-z0-9])${escape(phrase)}($|[^a-z0-9])`).test(text);

const NUMBER_WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
const COUNT = "(\\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis)";
const toCount = (s: string) => NUMBER_WORDS[s] ?? Number(s);

const TYPE_PATTERNS: [RegExp, PropertyType][] = [
  [/casas? (de|em) condominio/, "condo_house"],
  [/\bcobertura/, "penthouse"],
  [/\b(studio|studios|estudio|kitnet|kitinete|loft)\b/, "studio"],
  [/\b(apartamentos?|aptos?|apes?|ap)\b/, "apartment"],
  [/\b(casas?|sobrados?)\b/, "house"],
  [/\b(terrenos?|lotes?)\b/, "land"],
  [/\b(sala comercial|salas comerciais|loja|comercial|escritorio|galpao)\b/, "commercial"],
  [/\b(chacara|sitio|fazenda)\b/, "farm"],
];

/** Palavras que indicam cada comodidade (no leitor simples elas viram preferências, que não excluem) */
const AMENITY_WORDS: [RegExp, string][] = [
  [/varanda gourmet|espaco gourmet/, "varanda gourmet"],
  [/\b(varanda|sacada|terraco)\b/, "varanda"],
  [/\bpiscina\b/, "piscina"],
  [/\b(academia|fitness)\b/, "academia"],
  [/\bchurrasqueira\b/, "churrasqueira"],
  [/salao de festas/, "salão de festas"],
  [/\bportaria\b/, "portaria"],
  [/\belevador\b/, "elevador"],
  [/\bplayground\b/, "playground"],
  [/\b(pet|pets|cachorro|cachorros|gato|gatos|animais|animal)\b/, "pet"],
  [/ar[ -]condicionado/, "ar-condicionado"],
  [/\bplanejad[oa]s?\b/, "planejados"],
  [/\b(lavanderia|area de servico)\b/, "lavanderia"],
  [/\bbicicletario\b/, "bicicletário"],
  [/\bquintal\b/, "quintal"],
  [/\bjardim\b/, "jardim"],
  [/\bmobiliad[oa]\b/, "mobiliado"],
  [/\b(metro|estacao)\b/, "metrô"],
  [/\b(silencios[oa]|tranquil[oa]|sossegad[oa])\b/, "tranquilo"],
  [/\b(reformad[oa]|reforma)\b/, "reformado"],
  [/\bvista\b/, "vista"],
  [/\bsuites?\b/, "suíte"],
];

const NOT_ROOM = "(?!\\s*(?:m2|m²|metros|quartos?|dorm|suites?|banheiros?|vagas?))";
const MONEY = `(?:r\\$\\s*)?(\\d+(?:[.,]\\d+)*)\\s*(mil|k|milhoes|milhao|mi)?\\b${NOT_ROOM}`;

/** "1,2" + "milhao" → 1.200.000; "900" + "mil" → 900.000; "3.500" → 3.500 */
export function parseMoney(num: string, unit: string | undefined, purpose: "sale" | "rent" | undefined): number | undefined {
  let n: number;
  if (unit) n = Number(num.replace(/\./g, "").replace(",", "."));
  else if (/^\d{1,3}([.]\d{3})+$/.test(num)) n = Number(num.replace(/\./g, ""));
  else n = Number(num.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return undefined;
  if (unit === "mil" || unit === "k") n *= 1_000;
  else if (unit === "milhao" || unit === "milhoes" || unit === "mi") n *= 1_000_000;
  else if (purpose !== "rent" && n < 1000) n *= 1_000; // "até 900" numa compra = 900 mil
  return Math.round(n);
}

export function parseKeywords(text: string, ctx: SearchContext): SearchIntent {
  const t = normalize(text.slice(0, MAX_REQUEST_LENGTH));
  const raw: RawIntent = { neighborhoods: [], types: [], prefs: [] };

  if (/\b(alug\w*|locac\w*|locar)\b/.test(t)) raw.purpose = "rent";
  else if (/\b(compr\w*|venda|vender)\b/.test(t)) raw.purpose = "sale";
  const purpose = raw.purpose as "sale" | "rent" | undefined;

  // Cidade e bairros pelo nome
  const city = ctx.cities.find((c) => hasWord(t, normalize(c.name)));
  const hoodCity = (slug: string) => ctx.neighborhoodsByCity[slug] ?? [];
  let citySlug = city?.slug ?? ctx.defaultCity;
  let hoods = hoodCity(citySlug).filter((n) => hasWord(t, normalize(n.name)));
  if (!city && hoods.length === 0) {
    // Bairro de outra cidade citado sem a cidade: segue o bairro
    for (const c of ctx.cities) {
      const found = hoodCity(c.slug).filter((n) => hasWord(t, normalize(n.name)));
      if (found.length) {
        citySlug = c.slug;
        hoods = found;
        break;
      }
    }
  }
  raw.city = citySlug;
  raw.neighborhoods = hoods.map((n) => n.slug);

  // Tipo (casa em condomínio não conta também como casa)
  for (const [re, type] of TYPE_PATTERNS) {
    if (re.test(t) && !(type === "house" && raw.types!.includes("condo_house"))) raw.types!.push(type);
  }

  const count = (unit: string) => {
    const m = t.match(new RegExp(`${COUNT}\\s*(?:\\+|ou mais)?\\s*(?:${unit})`));
    return m ? toCount(m[1]) : undefined;
  };
  raw.bedroomsMin = count("quartos?|dormitorios?|dorms?");
  raw.bathroomsMin = count("banheiros?");
  raw.parkingMin = count("vagas?") ?? (/\b(com vaga|garagem)\b/.test(t) ? 1 : undefined);

  // Área
  const areaMax = t.match(/(?:ate|maximo|no maximo|menos de)\s*(\d{2,5})\s*(?:m2|m²|metros)/);
  const areaMin = t.match(/(?:a partir de|acima de|mais de|minimo|pelo menos|no minimo)?\s*(\d{2,5})\s*(?:m2|m²|metros)/);
  if (areaMax) raw.areaMax = Number(areaMax[1]);
  else if (areaMin) raw.areaMin = Number(areaMin[1]);

  // Preço
  const between = t.match(new RegExp(`entre\\s*${MONEY}\\s*e\\s*${MONEY}`));
  if (between) {
    const hi = parseMoney(between[3], between[4], purpose);
    raw.priceMax = hi;
    // "entre 500 e 700 mil": a unidade do segundo vale para o primeiro
    raw.priceMin = parseMoney(between[1], between[2] ?? between[4], purpose);
  } else {
    const max = t.match(new RegExp(`(?:ate|maximo|no maximo|abaixo de|menos de|por ate|teto de)\\s*${MONEY}`));
    const min = t.match(new RegExp(`(?:a partir de|acima de|mais de|minimo|pelo menos|no minimo)\\s*${MONEY}`));
    if (max) raw.priceMax = parseMoney(max[1], max[2], purpose);
    if (min) raw.priceMin = parseMoney(min[1], min[2], purpose);
  }

  if (/direto com (o )?(proprietario|dono)|sem corretor|\bproprietario\b/.test(t)) raw.advertiserKind = "owner";

  for (const [re, pref] of AMENITY_WORDS) if (re.test(t)) raw.prefs!.push(pref);
  if (raw.prefs!.includes("varanda gourmet")) raw.prefs = raw.prefs!.filter((p) => p !== "varanda");

  return sanitizeIntent(raw, ctx, "keywords");
}
