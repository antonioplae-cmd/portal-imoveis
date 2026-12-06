import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ListingPurpose, ListingStatus, PropertyType, BoostBand } from "@/lib/domain/types";
import { parsePoint } from "./listings";

export type OwnListing = {
  id: string;
  advertiser_kind: "broker" | "owner";
  purpose: ListingPurpose;
  property_type: PropertyType;
  price_cents: number | null;
  condo_fee_cents: number | null;
  iptu_cents: number | null;
  area_m2: number | null;
  bedrooms: number;
  suites: number;
  bathrooms: number;
  parking_spots: number;
  amenities: string[];
  city_id: string | null;
  neighborhood_id: string | null;
  geom_public: unknown;
  show_exact_address: boolean;
  title: string | null;
  description: string;
  ai_generated: boolean;
  status: ListingStatus;
  paused_reason: string | null;
  moderation_note: string | null;
  published_at: string | null;
  expires_at: string | null;
  boost_band: BoostBand;
  boost_until: string | null;
  photo_count: number;
  is_sample: boolean;
  updated_at: string;
  neighborhood: { name: string; slug: string } | null;
  city: { name: string; slug: string; uf: string } | null;
  private: { cep: string | null; street: string | null; number: string | null; complement: string | null; owner_name: string | null; owner_phone: string | null; owner_email: string | null; lat: number | null; lng: number | null } | null;
  media: { id: string; kind: "photo" | "video"; storage_path: string; position: number; width: number | null; height: number | null; poster_path: string | null; duration_s: number | null }[];
  lat: number | null;
  lng: number | null;
};

const SELECT =
  "*, neighborhood:neighborhoods(name, slug), city:cities(name, slug, uf), private:listing_private(cep, street, number, complement, owner_name, owner_phone, owner_email, geom_exact), media:listing_media(id, kind, storage_path, position, width, height, poster_path, duration_s)";

type Raw = Omit<OwnListing, "private" | "lat" | "lng"> & { private: (Omit<NonNullable<OwnListing["private"]>, "lat" | "lng"> & { geom_exact: unknown }) | null };

function shape(r: Raw): OwnListing {
  const pub = parsePoint(r.geom_public);
  const exact = r.private ? parsePoint(r.private.geom_exact) : null;
  const { geom_exact: _, ...priv } = r.private ?? { geom_exact: null };
  void _;
  return {
    ...r,
    media: [...(r.media ?? [])].sort((a, b) => a.position - b.position),
    private: r.private ? { ...(priv as Omit<NonNullable<OwnListing["private"]>, "lat" | "lng">), lat: exact?.[1] ?? null, lng: exact?.[0] ?? null } : null,
    lat: pub?.[1] ?? null,
    lng: pub?.[0] ?? null,
  };
}

/** Anúncio do próprio anunciante (o RLS garante que só o dono lê o endereço exato) */
export async function getOwnListing(id: string): Promise<OwnListing | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { data } = await supabase.from("listings").select(SELECT).eq("id", id).eq("advertiser_id", claims?.claims?.sub ?? "").maybeSingle();
  return data ? shape(data as unknown as Raw) : null;
}

export async function myListings(advertiserId: string): Promise<OwnListing[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("listings")
    .select(SELECT)
    .eq("advertiser_id", advertiserId)
    .neq("status", "removed")
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as Raw[]).map(shape);
}
