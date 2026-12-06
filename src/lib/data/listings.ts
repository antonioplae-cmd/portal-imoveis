import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { assembleResults, totalPages, type ResultSection } from "@/lib/domain/ranking";
import type { ListingCard } from "@/lib/domain/types";
import { SORTS, toDbFilters, type SearchFilters } from "@/lib/search/params";
import { RULES } from "@/config/rules";

export type City = { id: string; name: string; uf: string; slug: string; lat: number; lng: number; default_zoom: number; launched: boolean };
export type Neighborhood = { id: string; name: string; slug: string; city_id: string };

export const getCities = cache(async (): Promise<City[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("cities").select("id, name, uf, slug, center, default_zoom, launched").order("launched", { ascending: false }).order("name");
  if (error) throw error;
  return (data ?? []).map((c) => {
    const coords = parsePoint(c.center as unknown);
    return { ...c, lat: coords?.[1] ?? 0, lng: coords?.[0] ?? 0 } as City;
  });
});

export const getNeighborhoods = cache(async (citySlug: string): Promise<Neighborhood[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("neighborhoods")
    .select("id, name, slug, city_id, cities!inner(slug)")
    .eq("cities.slug", citySlug)
    .order("name");
  if (error) throw error;
  return (data ?? []).map(({ id, name, slug, city_id }) => ({ id, name, slug, city_id }));
});

/** O PostgREST devolve geometry como GeoJSON ou WKB hex; aceitamos os dois casos simples. */
export function parsePoint(value: unknown): [number, number] | null {
  if (value && typeof value === "object" && "coordinates" in value) {
    const c = (value as { coordinates: [number, number] }).coordinates;
    return [c[0], c[1]];
  }
  if (typeof value === "string" && /^[0-9a-f]+$/i.test(value) && value.length >= 42) {
    // EWKB little-endian com SRID: 01 01000020 E6100000 X(8) Y(8)
    const hex = value.slice(-32);
    const buf = Buffer.from(hex, "hex");
    return [buf.readDoubleLE(0), buf.readDoubleLE(8)];
  }
  return null;
}

export type SearchPage = {
  sections: ResultSection[];
  total: number;
  page: number;
  pages: number;
  mapItems: ListingCard[];
};

export async function searchPage(filters: SearchFilters): Promise<SearchPage> {
  const supabase = await createClient();
  const dbFilters = toDbFilters(filters);
  const pageIndex = filters.page - 1;
  const { pageSize, topoPerPage, destaquePerPage } = RULES.search;

  const [organic, topo, destaque] = await Promise.all([
    supabase.rpc("search_listings", {
      p_filters: dbFilters,
      p_sort: SORTS[filters.sort],
      p_limit: pageSize,
      p_offset: pageIndex * pageSize,
    }),
    supabase.rpc("search_band", { p_filters: dbFilters, p_band: "topo", p_limit: topoPerPage, p_page: pageIndex }),
    supabase.rpc("search_band", { p_filters: dbFilters, p_band: "destaque", p_limit: destaquePerPage, p_page: pageIndex }),
  ]);
  for (const r of [organic, topo, destaque]) if (r.error) throw r.error;

  const organicItems = (organic.data ?? []) as ListingCard[];
  const total = organicItems[0]?.total_count ?? (pageIndex > 0 ? await countOnly(dbFilters) : 0);
  const sections = assembleResults({
    topo: (topo.data ?? []) as ListingCard[],
    destaque: (destaque.data ?? []) as ListingCard[],
    organic: organicItems,
    limits: { topo: topoPerPage, destaque: destaquePerPage },
  });

  return {
    sections,
    total,
    page: filters.page,
    pages: totalPages(total, pageSize),
    mapItems: sections.flatMap((s) => s.items),
  };
}

async function countOnly(dbFilters: Record<string, unknown>): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("search_listings", { p_filters: dbFilters, p_limit: 1, p_offset: 0 });
  return ((data ?? []) as ListingCard[])[0]?.total_count ?? 0;
}

export async function featuredListings(citySlug: string, limit = 8): Promise<ListingCard[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("featured_listings", { p_city_slug: citySlug, p_limit: limit });
  if (error) throw error;
  return (data ?? []) as ListingCard[];
}

export async function recentListings(citySlug: string, limit = 8): Promise<ListingCard[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_listings", {
    p_filters: { city: citySlug },
    p_sort: "recent",
    p_limit: limit,
    p_offset: 0,
  });
  if (error) throw error;
  return (data ?? []) as ListingCard[];
}

/** Total de anúncios ativos por cidade (número real, para a home) */
export async function activeCount(citySlug: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("listing_cards")
    .select("id", { count: "exact", head: true })
    .eq("status", "active")
    .eq("city_slug", citySlug);
  return count ?? 0;
}

export type ListingDetail = ListingCard & {
  description: string;
  amenities: string[];
  media: { id: string; kind: "photo" | "video"; storage_path: string; alt_text: string | null; width: number | null; height: number | null; poster_path: string | null }[];
};

export const getListing = cache(async (id: string): Promise<ListingDetail | null> => {
  const supabase = await createClient();
  const [card, extra, media] = await Promise.all([
    supabase.from("listing_cards").select("*").eq("id", id).maybeSingle(),
    supabase.from("listings").select("description, amenities").eq("id", id).maybeSingle(),
    supabase
      .from("listing_media")
      .select("id, kind, storage_path, alt_text, width, height, poster_path")
      .eq("listing_id", id)
      .order("kind")
      .order("position"),
  ]);
  if (card.error) throw card.error;
  if (!card.data || !extra.data) return null;
  const rest = { ...card.data } as Record<string, unknown>;
  delete rest.search_tsv;
  delete rest.geom_public;
  return { ...(rest as ListingCard), ...extra.data, media: media.data ?? [] } as ListingDetail;
});

export async function listingsByAdvertiser(advertiserId: string, opts: { excludeId?: string; limit?: number } = {}): Promise<ListingCard[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_listings", {
    p_filters: { advertiser_id: advertiserId },
    p_sort: "recent",
    p_limit: (opts.limit ?? 24) + (opts.excludeId ? 1 : 0),
    p_offset: 0,
  });
  if (error) throw error;
  return ((data ?? []) as ListingCard[]).filter((l) => l.id !== opts.excludeId).slice(0, opts.limit ?? 24);
}

export type BrokerPublic = {
  profile_id: string;
  display_name: string;
  slug: string;
  avatar_path: string | null;
  bio: string | null;
  creci: string;
  creci_uf: string;
  creci_status: "pending" | "approved" | "rejected";
  is_sample: boolean;
  agency: { name: string; slug: string } | null;
  city: { name: string; uf: string } | null;
};

export const getBrokerBySlug = cache(async (slug: string): Promise<BrokerPublic | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("brokers")
    .select("profile_id, display_name, slug, avatar_path, bio, creci, creci_uf, creci_status, is_sample, agency:agencies(name, slug), city:cities(name, uf)")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as BrokerPublic | null;
});

export async function favoriteIds(): Promise<Set<string>> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return new Set();
  const { data } = await supabase.from("favorites").select("listing_id");
  return new Set((data ?? []).map((f) => f.listing_id));
}

export async function favoriteListings(): Promise<ListingCard[]> {
  const supabase = await createClient();
  const { data: favs } = await supabase.from("favorites").select("listing_id, created_at").order("created_at", { ascending: false });
  const ids = (favs ?? []).map((f) => f.listing_id);
  if (!ids.length) return [];
  const { data } = await supabase.from("listing_cards").select("*").in("id", ids);
  const byId = new Map(((data ?? []) as ListingCard[]).map((l) => [l.id, l]));
  return ids.map((id) => byId.get(id)).filter((l): l is ListingCard => Boolean(l));
}

/** Busca com IA: quais preferências cada anúncio menciona (id → preferências atendidas) */
export async function prefMatches(ids: string[], prefs: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!ids.length || !prefs.length) return out;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pref_matches", { p_ids: ids, p_prefs: prefs });
  if (error) throw error;
  for (const row of (data ?? []) as { id: string; pref: string }[]) {
    out.set(row.id, [...(out.get(row.id) ?? []), row.pref]);
  }
  return out;
}
