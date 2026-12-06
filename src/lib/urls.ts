import { slugify } from "./format";
import { PROPERTY_TYPE_LABEL, type ListingCard } from "./domain/types";

type ListingRef = Pick<ListingCard, "id" | "property_type" | "bedrooms" | "neighborhood_name" | "purpose">;

const UUID_AT_END = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** apartamento-2-quartos-venda-pinheiros-<uuid> */
export function listingSlug(l: ListingRef): string {
  const parts = [
    PROPERTY_TYPE_LABEL[l.property_type],
    l.bedrooms > 0 ? `${l.bedrooms} quartos` : "",
    l.purpose === "rent" ? "aluguel" : "venda",
    l.neighborhood_name,
  ];
  return `${slugify(parts.filter(Boolean).join(" "))}-${l.id}`;
}

export function idFromSlug(slug: string): string | null {
  const m = decodeURIComponent(slug).match(UUID_AT_END);
  return m ? m[1].toLowerCase() : null;
}

export function listingUrl(l: ListingRef): string {
  return `/imovel/${listingSlug(l)}`;
}

/** Link da vitrine exclusiva: o imóvel sem nenhum concorrente na página */
export function vitrineListingUrl(brokerSlug: string, l: ListingRef): string {
  return `/c/${brokerSlug}/${listingSlug(l)}`;
}

export function vitrineUrl(brokerSlug: string): string {
  return `/c/${brokerSlug}`;
}

export function mediaUrl(path: string | null | undefined, bucket = "listing-media"): string | null {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Páginas de cidade e bairro: /venda/sao-paulo, /aluguel/sao-paulo/pinheiros */
export const PURPOSE_SEGMENT = { sale: "venda", rent: "aluguel" } as const;
export function locationUrl(purpose: "sale" | "rent", citySlug: string, neighborhoodSlug?: string | null): string {
  return `/${PURPOSE_SEGMENT[purpose]}/${citySlug}${neighborhoodSlug ? `/${neighborhoodSlug}` : ""}`;
}
