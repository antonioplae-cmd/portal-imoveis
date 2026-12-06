import type { SearchFilters } from "./params";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { formatBRLShort } from "@/lib/format";

/** Nome legível de uma busca: "Apartamentos à venda em Pinheiros, 3+ quartos, até R$ 1 mi" */
export function describeSearch(f: SearchFilters, cityName: string, hoodNames: Record<string, string>): string {
  const what = f.types.length === 1 ? `${PROPERTY_TYPE_LABEL[f.types[0]]}s` : "Imóveis";
  const where = f.neighborhoods.length
    ? f.neighborhoods.slice(0, 3).map((n) => hoodNames[n] ?? n).join(", ") + (f.neighborhoods.length > 3 ? " e outros" : "")
    : cityName;
  const parts = [`${what} ${f.purpose === "rent" ? "para alugar" : "à venda"} em ${where}`];
  if (f.bedroomsMin) parts.push(`${f.bedroomsMin}+ quartos`);
  if (f.priceMax != null) parts.push(`até ${formatBRLShort(f.priceMax * 100)}`);
  else if (f.priceMin != null) parts.push(`a partir de ${formatBRLShort(f.priceMin * 100)}`);
  if (f.amenities.length) parts.push(`com ${f.amenities.map((a) => a.toLowerCase()).join(", ")}`);
  if (f.q) parts.push(`"${f.q}"`);
  return parts.join(", ").slice(0, 140);
}
