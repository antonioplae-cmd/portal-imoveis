import type { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import { listingUrl, locationUrl, vitrineUrl } from "@/lib/urls";
import { SITE } from "@/config/site";
import type { ListingCard } from "@/lib/domain/types";

/** Refeito a cada hora: anúncios novos entram sem novo deploy */
export const revalidate = 3600;

type Row = Pick<ListingCard, "id" | "property_type" | "bedrooms" | "neighborhood_name" | "purpose"> & {
  city_slug: string;
  neighborhood_slug: string | null;
  broker_slug: string | null;
  confirmed_at: string | null;
  published_at: string | null;
};

const STATIC: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/busca", priority: 0.8, changeFrequency: "daily" },
  { path: "/feed", priority: 0.5, changeFrequency: "daily" },
  { path: "/planos", priority: 0.6, changeFrequency: "weekly" },
  { path: "/para-corretores", priority: 0.6, changeFrequency: "weekly" },
  { path: "/para-investidores", priority: 0.6, changeFrequency: "weekly" },
  { path: "/como-ordenamos", priority: 0.3, changeFrequency: "monthly" },
  { path: "/termos", priority: 0.2, changeFrequency: "monthly" },
  { path: "/privacidade", priority: 0.2, changeFrequency: "monthly" },
];

async function activeListings(): Promise<Row[]> {
  const db = createPublicClient();
  const rows: Row[] = [];
  // Busca em páginas de 1000 (limite da API); 50 mil é o teto de URLs de um sitemap
  for (let from = 0; from < 45_000; from += 1000) {
    let q = db
      .from("listing_cards")
      .select("id, property_type, bedrooms, neighborhood_name, purpose, city_slug, neighborhood_slug, broker_slug, confirmed_at, published_at")
      .eq("status", "active")
      .order("id")
      .range(from, from + 999);
    // Anúncios de exemplo não vão para o Google
    if (!SITE.isPreview) q = q.eq("is_sample", false);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const abs = (path: string) => `${SITE.url}${path}`;
  const entries: MetadataRoute.Sitemap = STATIC.map((s) => ({ url: abs(s.path), changeFrequency: s.changeFrequency, priority: s.priority }));
  let listings: Row[] = [];
  try {
    listings = await activeListings();
  } catch (e) {
    // Sem banco, o sitemap sai só com as páginas fixas (não derruba o build)
    console.error("sitemap: falha ao ler anúncios", e);
    return entries;
  }

  const locations = new Map<string, string | null>();
  const vitrines = new Map<string, string | null>();
  const newest = (a: string | null | undefined, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
  for (const l of listings) {
    const when = l.confirmed_at ?? l.published_at;
    const city = locationUrl(l.purpose, l.city_slug);
    locations.set(city, newest(locations.get(city), when));
    if (l.neighborhood_slug) {
      const hood = locationUrl(l.purpose, l.city_slug, l.neighborhood_slug);
      locations.set(hood, newest(locations.get(hood), when));
    }
    if (l.broker_slug) vitrines.set(l.broker_slug, newest(vitrines.get(l.broker_slug), when));
  }
  for (const [path, when] of locations) entries.push({ url: abs(path), lastModified: when ?? undefined, changeFrequency: "daily", priority: path.split("/").length > 3 ? 0.6 : 0.7 });
  for (const [slug, when] of vitrines) entries.push({ url: abs(vitrineUrl(slug)), lastModified: when ?? undefined, changeFrequency: "weekly", priority: 0.4 });
  for (const l of listings) entries.push({ url: abs(listingUrl(l)), lastModified: l.confirmed_at ?? l.published_at ?? undefined, changeFrequency: "weekly", priority: 0.5 });
  return entries;
}
