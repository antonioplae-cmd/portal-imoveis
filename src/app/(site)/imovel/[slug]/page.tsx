import { brokerContactTeaser } from "@/lib/data/broker-contact";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { favoriteIds, getListing, listingsByAdvertiser } from "@/lib/data/listings";
import { idFromSlug, listingSlug, mediaUrl } from "@/lib/urls";
import { ListingDetail } from "@/components/listing/ListingDetail";
import { formatBRL } from "@/lib/format";

async function load(slug: string) {
  const id = idFromSlug(slug);
  if (!id) return null;
  return getListing(id);
}

export async function generateMetadata({ params }: PageProps<"/imovel/[slug]">): Promise<Metadata> {
  const listing = await load((await params).slug);
  if (!listing) return { title: "Imóvel não encontrado" };
  const cover = listing.media.find((m) => m.kind === "photo");
  return {
    title: listing.title,
    description: `${formatBRL(listing.price_cents)} · ${listing.neighborhood_name}, ${listing.city_name}. ${listing.description.slice(0, 140)}`,
    alternates: { canonical: `/imovel/${listingSlug(listing)}` },
    openGraph: { images: cover ? [mediaUrl(cover.storage_path)!] : [] },
    robots: listing.is_sample ? { index: false } : undefined,
  };
}

export default async function ListingPage({ params }: PageProps<"/imovel/[slug]">) {
  const { slug } = await params;
  const listing = await load(slug);
  if (!listing) notFound();
  if (slug !== listingSlug(listing)) permanentRedirect(`/imovel/${listingSlug(listing)}`);

  const [sameAdvertiser, favs, contact] = await Promise.all([
    listingsByAdvertiser(listing.advertiser_id, { excludeId: listing.id, limit: 6 }),
    favoriteIds(),
    listing.advertiser_kind === "broker" ? brokerContactTeaser(listing.advertiser_id) : null,
  ]);

  return (
    <ListingDetail listing={listing} sameAdvertiser={sameAdvertiser} favorite={favs.has(listing.id)} favorites={favs} brokerContact={contact} context="portal" />
  );
}
