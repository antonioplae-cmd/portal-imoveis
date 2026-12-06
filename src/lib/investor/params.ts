import type { PropertyType } from "@/lib/domain/types";
import { TYPE_PARAM } from "@/lib/search/params";
import { SITE } from "@/config/site";

export type OpportunityFilters = {
  city: string;
  purpose: "sale" | "rent";
  types: PropertyType[];
  minDiscount: number;
  page: number;
};

export const DISCOUNT_OPTIONS = [15, 20, 25, 30, 40] as const;

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseOpportunityParams(raw: Raw, citySlugs: string[]): OpportunityFilters {
  const city = first(raw.cidade);
  const discount = Number(first(raw.desconto));
  const tipo = first(raw.tipo);
  const page = Math.min(Math.max(Number(first(raw.pagina)) || 1, 1), 200);
  return {
    city: city && citySlugs.includes(city) ? city : SITE.defaultCitySlug,
    purpose: first(raw.finalidade) === "aluguel" ? "rent" : "sale",
    types: tipo && TYPE_PARAM[tipo] ? [TYPE_PARAM[tipo]] : [],
    minDiscount: Number.isFinite(discount) && discount >= 5 && discount <= 60 ? Math.round(discount) : 15,
    page,
  };
}

export function opportunityQuery(f: OpportunityFilters, page = f.page): string {
  const reverse = Object.fromEntries(Object.entries(TYPE_PARAM).map(([k, v]) => [v, k]));
  const p = new URLSearchParams({ cidade: f.city, finalidade: f.purpose === "rent" ? "aluguel" : "venda", desconto: String(f.minDiscount) });
  if (f.types[0]) p.set("tipo", reverse[f.types[0]]);
  if (page > 1) p.set("pagina", String(page));
  return p.toString();
}
