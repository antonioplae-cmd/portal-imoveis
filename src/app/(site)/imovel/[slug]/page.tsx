import { brokerContactTeaser } from "@/lib/data/broker-contact";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { favoriteIds, getListing, listingsByAdvertiser } from "@/lib/data/listings";
import { idFromSlug, listingSlug, listingUrl, locationUrl, mediaUrl } from "@/lib/urls";
import { JsonLd } from "@/components/seo/JsonLd";
import { SITE } from "@/config/site";
import { ListingDetail } from "@/components/listing/ListingDetail";
import { formatBRL } from "@/lib/format";

async function load(slug: string) {
  const id = idFromSlug(slug);
  if (!id) return null;
  return getListing(id);
}

const SCHEMA_TYPE: Record<string, string> = {
  apartment: "Apartment", studio: "Apartment", penthouse: "Apartment",
  house: "SingleFamilyResidence", condo_house: "SingleFamilyResidence",
};

/** schema.org: anúncio com o preço e o imóvel (sem o endereço exato, que é privado) */
function listingJsonLd(l: NonNullable<Awaited<ReturnType<typeof load>>>) {
  const url = `${SITE.url}${listingUrl(l)}`;
  const photos = l.media.filter((m) => m.kind === "photo").slice(0, 6).map((m) => mediaUrl(m.storage_path)!);
  const purposeWord = l.purpose === "rent" ? "para alugar" : "à venda";
  return [
    {
      "@context": "https://schema.org",
      "@type": "RealEstateListing",
      name: l.title,
      url,
      image: photos,
      datePosted: l.published_at ?? undefined,
      offers: {
        "@type": "Offer",
        price: (l.price_cents / 100).toFixed(2),
        priceCurrency: "BRL",
        businessFunction: l.purpose === "rent" ? "http://purl.org/goodrelations/v1#LeaseOut" : "http://purl.org/goodrelations/v1#Sell",
        availability: "https://schema.org/InStock",
      },
      about: {
        "@type": SCHEMA_TYPE[l.property_type] ?? "Accommodation",
        numberOfRooms: l.bedrooms || undefined,
        numberOfBathroomsTotal: l.bathrooms || undefined,
        floorSize: { "@type": "QuantitativeValue", value: Number(l.area_m2), unitCode: "MTK" },
        address: { "@type": "PostalAddress", addressLocality: l.city_name, addressRegion: l.city_uf, addressCountry: "BR", streetAddress: undefined },
        containedInPlace: { "@type": "Place", name: `${l.neighborhood_name}, ${l.city_name}` },
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: `Imóveis ${purposeWord} em ${l.city_name}`, item: `${SITE.url}${locationUrl(l.purpose, l.city_slug)}` },
        { "@type": "ListItem", position: 2, name: l.neighborhood_name, item: `${SITE.url}${locationUrl(l.purpose, l.city_slug, l.neighborhood_slug)}` },
        { "@type": "ListItem", position: 3, name: l.title, item: url },
      ],
    },
  ];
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
    <>
      <JsonLd data={listingJsonLd(listing)} />
      <ListingDetail listing={listing} sameAdvertiser={sameAdvertiser} favorite={favs.has(listing.id)} favorites={favs} brokerContact={contact} context="portal" />
    </>
  );
}
