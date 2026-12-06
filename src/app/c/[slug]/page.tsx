import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { favoriteIds, getBrokerBySlug, listingsByAdvertiser } from "@/lib/data/listings";
import { ListingCard } from "@/components/listing/ListingCard";
import { ShareButton } from "@/components/listing/ClientBits";
import { vitrineUrl } from "@/lib/urls";
import { brokerRating, brokerReviews } from "@/lib/data/reviews";
import { getCurrentUser } from "@/lib/data/auth";
import { RatingSummary } from "@/components/reviews/RatingSummary";
import { BrokerContactCard } from "@/components/advertiser/BrokerContactCard";
import { brokerContactTeaser } from "@/lib/data/broker-contact";
import { ReviewList } from "@/components/reviews/ReviewList";

export async function generateMetadata({ params }: PageProps<"/c/[slug]">): Promise<Metadata> {
  const broker = await getBrokerBySlug((await params).slug);
  if (!broker) return {};
  return {
    title: `Imóveis de ${broker.display_name}`,
    description: broker.bio ?? `Imóveis anunciados por ${broker.display_name}, CRECI ${broker.creci}-${broker.creci_uf}.`,
    robots: broker.is_sample ? { index: false } : undefined,
  };
}

export default async function VitrinePage({ params, searchParams }: PageProps<"/c/[slug]">) {
  const { slug } = await params;
  const { finalidade, denuncia } = await searchParams;
  const broker = await getBrokerBySlug(slug);
  if (!broker) notFound();
  const [all, favs, rating, reviews, user, contact] = await Promise.all([
    listingsByAdvertiser(broker.profile_id, { limit: 60 }),
    favoriteIds(),
    brokerRating(broker.profile_id),
    brokerReviews(broker.profile_id),
    getCurrentUser(),
    brokerContactTeaser(broker.profile_id),
  ]);
  const purpose = finalidade === "aluguel" ? "rent" : finalidade === "venda" ? "sale" : null;
  const listings = purpose ? all.filter((l) => l.purpose === purpose) : all;
  const counts = { sale: all.filter((l) => l.purpose === "sale").length, rent: all.filter((l) => l.purpose === "rent").length };

  const tab = (value: string | null, label: string, n: number) => (
    <Link
      href={value ? `${vitrineUrl(slug)}?finalidade=${value}` : vitrineUrl(slug)}
      aria-current={(finalidade ?? null) === value ? "page" : undefined}
      className={`rounded-full px-4 py-1.5 text-sm font-semibold ${(finalidade ?? null) === value ? "bg-brand-900 text-white" : "bg-surface text-muted hover:text-ink"}`}
    >
      {label} ({n})
    </Link>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {broker.is_sample && (
        <p className="mb-6 rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          Vitrine de <strong>exemplo</strong>: corretor e imóveis fictícios, só para desenvolvimento.
        </p>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold">Imóveis de {broker.display_name}</h1>
          <a href="#avaliacoes" className="mt-1 inline-block hover:underline"><RatingSummary average={rating.average} reviews={rating.reviews} /></a>
          {broker.bio && <p className="mt-2 text-muted">{broker.bio}</p>}
          <p className="mt-1 text-sm text-muted">CRECI {broker.creci}-{broker.creci_uf}{broker.agency ? ` · ${broker.agency.name}` : ""}</p>
        </div>
        <div className="flex w-full flex-col items-stretch gap-3 sm:w-80">
          {contact && <BrokerContactCard brokerId={broker.profile_id} teaser={contact} />}
          <ShareButton path={vitrineUrl(slug)} title={`Imóveis de ${broker.display_name}`} label="Compartilhar vitrine" />
        </div>
      </div>
      <nav aria-label="Finalidade" className="mt-6 flex flex-wrap gap-2">
        {tab(null, "Todos", all.length)}
        {counts.sale > 0 && tab("venda", "Venda", counts.sale)}
        {counts.rent > 0 && tab("aluguel", "Aluguel", counts.rent)}
      </nav>
      {listings.length === 0 ? (
        <p className="mt-10 text-center text-muted">Nenhum imóvel ativo no momento.</p>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((l, i) => (
            <ListingCard key={l.id} listing={l} favorite={favs.has(l.id)} vitrineSlug={slug} showBand={false} priority={i < 3} />
          ))}
        </div>
      )}

      <section id="avaliacoes" className="mt-12 scroll-mt-24" aria-labelledby="titulo-avaliacoes">
        <h2 id="titulo-avaliacoes" className="text-xl font-semibold">Avaliações de quem visitou</h2>
        <p className="mt-1 text-sm text-muted">
          Só quem agendou uma visita pelo portal, com identidade confirmada, pode avaliar. O corretor pode responder, e a equipe remove avaliações falsas ou ofensivas.
        </p>
        <div className="mt-2"><RatingSummary average={rating.average} reviews={rating.reviews} /></div>
        {denuncia && <p role="status" className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">Denúncia recebida. A equipe vai analisar.</p>}
        <ReviewList reviews={reviews} brokerName={broker.display_name} back={vitrineUrl(slug)} canReport={!!user} />
      </section>
    </div>
  );
}
