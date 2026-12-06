export type ListingPurpose = "sale" | "rent";
export type PropertyType =
  | "apartment"
  | "house"
  | "condo_house"
  | "studio"
  | "penthouse"
  | "land"
  | "commercial"
  | "farm";
export type BoostBand = "none" | "home" | "destaque" | "topo";
export type AdvertiserKind = "broker" | "owner";
export type ListingStatus = "draft" | "pending_review" | "active" | "paused" | "sold" | "rented" | "removed";

/** Linha da view listing_cards (como devolvida pelas funções de busca) */
export type ListingCard = {
  id: string;
  title: string;
  purpose: ListingPurpose;
  property_type: PropertyType;
  price_cents: number;
  condo_fee_cents: number | null;
  iptu_cents: number | null;
  area_m2: number;
  bedrooms: number;
  suites: number;
  bathrooms: number;
  parking_spots: number;
  price_per_m2: number;
  city_id: string;
  city_slug: string;
  city_name: string;
  city_uf: string;
  neighborhood_id: string;
  neighborhood_slug: string;
  neighborhood_name: string;
  lat: number;
  lng: number;
  show_exact_address: boolean;
  advertiser_id: string;
  advertiser_kind: AdvertiserKind;
  agency_id: string | null;
  advertiser_name: string | null;
  broker_slug: string | null;
  creci: string | null;
  creci_uf: string | null;
  broker_verified: boolean;
  advertiser_avatar: string | null;
  status: ListingStatus;
  published_at: string | null;
  confirmed_at: string | null;
  expires_at: string | null;
  active_boost: BoostBand;
  photo_count: number;
  has_video: boolean;
  is_sample: boolean;
  created_at: string;
  cover_path: string | null;
  /** Selo de preço: comparáveis do bairro, razão preço/m² ÷ mediana e a mediana */
  price_comparables?: number | null;
  price_ratio?: number | null;
  price_median_m2?: number | null;
  /** Nota média do corretor e número de avaliações publicadas */
  advertiser_rating?: number | string | null;
  advertiser_reviews?: number;
  relevance?: number;
  total_count?: number;
  band_pool_size?: number;
};

export const PROPERTY_TYPE_LABEL: Record<PropertyType, string> = {
  apartment: "Apartamento",
  house: "Casa",
  condo_house: "Casa em condomínio",
  studio: "Studio",
  penthouse: "Cobertura",
  land: "Terreno",
  commercial: "Comercial",
  farm: "Chácara",
};

export const PURPOSE_LABEL: Record<ListingPurpose, string> = {
  sale: "Venda",
  rent: "Aluguel",
};
