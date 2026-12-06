import Image from "next/image";
import Link from "next/link";
import type { ListingDetail as Detail } from "@/lib/data/listings";
import type { ListingCard as Card } from "@/lib/domain/types";
import { PROPERTY_TYPE_LABEL, PURPOSE_LABEL } from "@/lib/domain/types";
import { formatArea, formatBRL, plural, relativeDays } from "@/lib/format";
import { listingUrl, locationUrl, mediaUrl, vitrineListingUrl, vitrineUrl } from "@/lib/urls";
import { IconArea, IconBath, IconBed, IconCalendar, IconCar, IconCheck, IconPin, IconShield } from "@/components/ui/icons";
import { RatingSummary } from "@/components/reviews/RatingSummary";
import { Gallery } from "./Gallery";
import { AdvertiserBadge, BandBadge, SampleBadge } from "./Badges";
import { ListingMapLazy, ShareButton, ViewTracker } from "./ClientBits";
import { LeadContact } from "./LeadContact";
import { ReportListing } from "./ReportListing";
import { FavoriteButton } from "./FavoriteButton";
import { ListingCard } from "./ListingCard";
import { PriceBadgeExplainer } from "./PriceBadge";
import { BrokerContactCard } from "@/components/advertiser/BrokerContactCard";
import type { BrokerContactTeaser } from "@/lib/data/broker-contact";

type Props = {
  listing: Detail;
  sameAdvertiser: Card[];
  favorite: boolean;
  favorites: Set<string>;
  /** Contato público do corretor (só anúncios de corretor aprovado) */
  brokerContact?: BrokerContactTeaser | null;
  /** "portal": página normal; "vitrine": dentro da vitrine exclusiva do corretor */
  context: "portal" | "vitrine";
};

export function ListingDetail({ listing: l, sameAdvertiser, favorite, favorites, brokerContact, context }: Props) {
  const photos = l.media
    .filter((m) => m.kind === "photo")
    .map((m, i) => ({ src: mediaUrl(m.storage_path)!, alt: m.alt_text ?? `Foto ${i + 1} do imóvel` }));
  const video = l.media.find((m) => m.kind === "video");
  const advertiserName = l.advertiser_name ?? (l.advertiser_kind === "owner" ? "o proprietário" : "o corretor");
  const vitrineSlug = context === "vitrine" ? l.broker_slug ?? undefined : undefined;
  const shareSlug = l.broker_slug;
  const sharePath = shareSlug ? vitrineListingUrl(shareSlug, l) : listingUrl(l);

  const facts = [
    { icon: IconArea, label: "Área", value: formatArea(l.area_m2) },
    l.bedrooms > 0 && { icon: IconBed, label: "Quartos", value: `${l.bedrooms}${l.suites ? ` (${plural(l.suites, "suíte", "suítes")})` : ""}` },
    l.bathrooms > 0 && { icon: IconBath, label: "Banheiros", value: String(l.bathrooms) },
    { icon: IconCar, label: "Vagas", value: String(l.parking_spots) },
  ].filter(Boolean) as { icon: typeof IconArea; label: string; value: string }[];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <ViewTracker listingId={l.id} />
      {l.is_sample && (
        <p className="mb-4 rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          Anúncio de <strong>exemplo</strong>, criado só para o desenvolvimento do site. Os dados, as fotos e o anunciante são fictícios.
        </p>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <Gallery
            photos={photos}
            badges={
              <>
                {context === "portal" && <BandBadge band={l.active_boost} />}
                {l.is_sample && <SampleBadge />}
              </>
            }
          />

          <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-muted">
                {PROPERTY_TYPE_LABEL[l.property_type]} · {PURPOSE_LABEL[l.purpose]}
              </p>
              <h1 className="mt-1 text-2xl font-semibold leading-snug">{l.title}</h1>
              <p className="mt-1 flex items-center gap-1 text-muted">
                <IconPin size={16} />
                {context === "portal" ? (
                  <>
                    <Link href={locationUrl(l.purpose, l.city_slug, l.neighborhood_slug)} className="hover:underline">{l.neighborhood_name}</Link>,{" "}
                    <Link href={locationUrl(l.purpose, l.city_slug)} className="hover:underline">{l.city_name}</Link> - {l.city_uf}
                  </>
                ) : (
                  <>{l.neighborhood_name}, {l.city_name} - {l.city_uf}</>
                )}
              </p>
              <p className="mt-2 text-2xl font-bold lg:hidden">
                {formatBRL(l.price_cents)}
                {l.purpose === "rent" && <span className="text-base font-medium text-muted">/mês</span>}
              </p>
            </div>
            <div className="flex gap-2">
              <ShareButton path={sharePath} title={l.title} listingId={l.id} />
              <FavoriteButton listingId={l.id} initial={favorite} className="ring-1 ring-line" />
            </div>
          </div>

          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Características principais">
            {facts.map(({ icon: Icon, label, value }) => (
              <li key={label} className="rounded-xl border border-line p-3">
                <Icon className="text-brand-600" />
                <p className="mt-1 text-xs text-muted">{label}</p>
                <p className="font-semibold">{value}</p>
              </li>
            ))}
          </ul>

          <section className="mt-8" aria-labelledby="descricao">
            <h2 id="descricao" className="text-lg font-semibold">Descrição</h2>
            <div className="mt-2 space-y-3 whitespace-pre-line leading-relaxed text-ink">{l.description}</div>
          </section>

          {l.amenities.length > 0 && (
            <section className="mt-8" aria-labelledby="comodidades">
              <h2 id="comodidades" className="text-lg font-semibold">Comodidades</h2>
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {l.amenities.map((a) => (
                  <li key={a} className="flex items-center gap-2 text-sm">
                    <IconCheck size={16} className="text-brand-600" /> {a}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {video && (
            <section className="mt-8" aria-labelledby="video">
              <h2 id="video" className="text-lg font-semibold">Vídeo</h2>
              <video controls preload="metadata" poster={mediaUrl(video.poster_path) ?? undefined} className="mt-3 max-h-[75vh] w-full rounded-xl bg-black object-contain">
                <source src={mediaUrl(video.storage_path)!} />
              </video>
            </section>
          )}

          <section className="mt-8" aria-labelledby="localizacao">
            <h2 id="localizacao" className="text-lg font-semibold">Localização</h2>
            <p className="mt-1 text-sm text-muted">
              {l.show_exact_address
                ? `${l.neighborhood_name}, ${l.city_name}.`
                : `Localização aproximada em ${l.neighborhood_name}. O endereço exato é informado pelo anunciante.`}
            </p>
            <div className="mt-3 h-72 overflow-hidden rounded-xl border border-line">
              <ListingMapLazy lat={l.lat} lng={l.lng} exact={l.show_exact_address} />
            </div>
          </section>
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-2xl border border-line p-5 shadow-sm">
            <p className="text-3xl font-bold">
              {formatBRL(l.price_cents)}
              {l.purpose === "rent" && <span className="text-base font-medium text-muted">/mês</span>}
            </p>
            <dl className="mt-3 space-y-1 text-sm">
              {l.condo_fee_cents != null && (
                <div className="flex justify-between"><dt className="text-muted">Condomínio</dt><dd>{formatBRL(l.condo_fee_cents)}</dd></div>
              )}
              {l.iptu_cents != null && (
                <div className="flex justify-between"><dt className="text-muted">IPTU</dt><dd>{formatBRL(l.iptu_cents)}</dd></div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted">Preço por m²</dt>
                <dd>{formatBRL(Math.round(l.price_per_m2 * 100))}</dd>
              </div>
            </dl>
            <PriceBadgeExplainer listing={l} />
            <p className="mt-3 text-xs text-muted">
              Disponibilidade confirmada pelo anunciante {relativeDays(l.confirmed_at)}.
            </p>

            <div className="mt-5 border-t border-line pt-5">
              <div className="flex items-center gap-3">
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-brand-100">
                  {l.advertiser_avatar ? (
                    <Image src={mediaUrl(l.advertiser_avatar, "avatars")!} alt="" fill sizes="48px" className="object-cover" />
                  ) : (
                    <span className="grid h-full place-items-center text-lg font-bold text-brand-800">{advertiserName.charAt(0)}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold">{l.advertiser_name}</p>
                  {l.advertiser_kind === "broker" && l.creci && (
                    <p className="text-xs text-muted">CRECI {l.creci} - {l.creci_uf}</p>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <AdvertiserBadge listing={l} />
                {l.advertiser_kind === "broker" && l.broker_slug && (
                  <Link href={`${vitrineUrl(l.broker_slug)}#avaliacoes`} className="hover:underline">
                    <RatingSummary average={l.advertiser_rating} reviews={l.advertiser_reviews} />
                  </Link>
                )}
              </div>
              {l.broker_verified && (
                <p className="mt-2 flex items-start gap-1 text-xs text-muted">
                  <IconShield size={14} className="mt-0.5 shrink-0" /> CRECI conferido pela nossa moderação.
                </p>
              )}
              <div id="contato" className="mt-4 scroll-mt-24">
                {brokerContact && (
                  <div className="mb-3">
                    <BrokerContactCard brokerId={l.advertiser_id} listingId={l.id} teaser={brokerContact} />
                  </div>
                )}
                <LeadContact
                  listingId={l.id}
                  listingTitle={l.title}
                  advertiserName={advertiserName}
                  advertiserLabel={l.advertiser_kind === "owner" ? "o proprietário" : "o corretor"}
                  source={context === "vitrine" ? "vitrine" : "listing"}
                />
                <Link
                  href={`/visitas/agendar/${l.id}`}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-brand-900 px-4 py-3 font-semibold text-brand-900 hover:bg-brand-50"
                >
                  <IconCalendar size={18} /> Agendar visita
                </Link>
                <p className="mt-2 flex items-start gap-1 text-xs text-muted">
                  <IconShield size={14} className="mt-0.5 shrink-0" /> Visitas pelo portal só com identidade confirmada do visitante.
                </p>
              </div>
              {context === "portal" && l.broker_slug && (
                <Link href={vitrineUrl(l.broker_slug)} className="mt-3 block text-center text-sm font-semibold text-brand-700 underline">
                  Ver todos os imóveis de {l.advertiser_name}
                </Link>
              )}
            </div>
          </div>
          <p className="mt-3 px-1 text-xs text-muted">
            Anúncio publicado {relativeDays(l.published_at)}. Código {l.id.slice(0, 8).toUpperCase()}.
          </p>
          <ReportListing listingId={l.id} />
        </aside>
      </div>

      {sameAdvertiser.length > 0 && (
        <section className="mt-12" aria-labelledby="mesmo-anunciante">
          <h2 id="mesmo-anunciante" className="text-xl font-semibold">Mais imóveis de {l.advertiser_name}</h2>
          <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {sameAdvertiser.slice(0, 6).map((item) => (
              <ListingCard key={item.id} listing={item} favorite={favorites.has(item.id)} vitrineSlug={vitrineSlug} showBand={false} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
