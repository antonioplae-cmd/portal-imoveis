import "server-only";
import { createClient } from "@/lib/supabase/server";
import { listingUrl, mediaUrl } from "@/lib/urls";

export type FeedItem = {
  id: string;
  title: string;
  purpose: "sale" | "rent";
  priceCents: number;
  areaM2: number;
  bedrooms: number;
  parkingSpots: number;
  place: string;
  advertiserName: string | null;
  advertiserKind: "broker" | "owner";
  brokerVerified: boolean;
  videoUrl: string;
  posterUrl: string | null;
  url: string;
  isSample: boolean;
};

type Row = {
  id: string; title: string; purpose: "sale" | "rent"; property_type: string; price_cents: number; area_m2: number; bedrooms: number; parking_spots: number;
  city_name: string; city_uf: string; neighborhood_name: string; advertiser_name: string | null; advertiser_kind: "broker" | "owner"; broker_slug: string | null;
  broker_verified: boolean; video_path: string; poster_path: string | null; duration_s: number; is_sample: boolean;
};

export const FEED_PAGE = 6;

/** Página do feed: vídeos de anúncios ativos cujo plano inclui o feed (a ordem vem do banco) */
export async function getFeed(cityId: string | null, offset: number): Promise<FeedItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("feed_listings", { p_city: cityId, p_offset: offset, p_limit: FEED_PAGE });
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id,
    title: r.title,
    purpose: r.purpose,
    priceCents: Number(r.price_cents),
    areaM2: Number(r.area_m2),
    bedrooms: r.bedrooms,
    parkingSpots: r.parking_spots,
    place: `${r.neighborhood_name}, ${r.city_name}`,
    advertiserName: r.advertiser_name,
    advertiserKind: r.advertiser_kind,
    brokerVerified: r.broker_verified,
    videoUrl: mediaUrl(r.video_path)!,
    posterUrl: mediaUrl(r.poster_path),
    url: listingUrl({ id: r.id, property_type: r.property_type as never, bedrooms: r.bedrooms, neighborhood_name: r.neighborhood_name, purpose: r.purpose }),
    isSample: r.is_sample,
  }));
}
