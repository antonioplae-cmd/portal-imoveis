import { brokerContactTeaser } from "@/lib/data/broker-contact";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { favoriteIds, getBrokerBySlug, getListing, listingsByAdvertiser } from "@/lib/data/listings";
import { idFromSlug, listingSlug, listingUrl, vitrineUrl } from "@/lib/urls";
import { ListingDetail } from "@/components/listing/ListingDetail";
import { IconChevronLeft } from "@/components/ui/icons";

async function load(slug: string, imovel: string) {
  const id = idFromSlug(imovel);
  const broker = await getBrokerBySlug(slug);
  if (!id || !broker) return null;
  const listing = await getListing(id);
  // O imóvel precisa ser deste corretor: a vitrine nunca mostra anúncio de outro anunciante
  if (!listing || listing.advertiser_id !== broker.profile_id) return null;
  return { broker, listing };
}

export async function generateMetadata({ params }: PageProps<"/c/[slug]/[imovel]">): Promise<Metadata> {
  const { slug, imovel } = await params;
  const data = await load(slug, imovel);
  if (!data) return {};
  return {
    title: `${data.listing.title} · ${data.broker.display_name}`,
    // A versão indexável é a página do portal; a vitrine é o link de compartilhamento
    alternates: { canonical: listingUrl(data.listing) },
    robots: { index: false, follow: false },
  };
}

export default async function VitrineListingPage({ params }: PageProps<"/c/[slug]/[imovel]">) {
  const { slug, imovel } = await params;
  const data = await load(slug, imovel);
  if (!data) notFound();
  const { broker, listing } = data;
  if (imovel !== listingSlug(listing)) permanentRedirect(`/c/${slug}/${listingSlug(listing)}`);

  const [sameAdvertiser, favs, contact] = await Promise.all([
    listingsByAdvertiser(broker.profile_id, { excludeId: listing.id, limit: 6 }),
    favoriteIds(),
    listing.advertiser_kind === "broker" ? brokerContactTeaser(broker.profile_id) : null,
  ]);

  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-4">
        <Link href={vitrineUrl(slug)} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
          <IconChevronLeft size={16} /> Todos os imóveis de {broker.display_name}
        </Link>
      </div>
      <ListingDetail listing={listing} sameAdvertiser={sameAdvertiser} favorite={favs.has(listing.id)} favorites={favs} brokerContact={contact} context="vitrine" />
    </>
  );
}
