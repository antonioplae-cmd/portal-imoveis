import type React from "react";
import Image from "next/image";
import Link from "next/link";
import type { ListingCard as Card } from "@/lib/domain/types";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { formatArea, formatBRL } from "@/lib/format";
import { listingUrl, mediaUrl, vitrineListingUrl } from "@/lib/urls";
import { IconArea, IconBath, IconBed, IconCar, IconCheck } from "@/components/ui/icons";
import { AdvertiserBadge, BandBadge, SampleBadge } from "./Badges";
import { RatingSummary } from "@/components/reviews/RatingSummary";
import { FavoriteButton } from "./FavoriteButton";
import { PriceBadgeChip } from "./PriceBadge";

type Props = {
  listing: Card;
  favorite?: boolean;
  /** Na vitrine do corretor, os links continuam dentro da vitrine */
  vitrineSlug?: string;
  /** Primeiros cartões da tela: carrega sem esperar a rolagem (LCP) */
  priority?: boolean;
  showBand?: boolean;
  layout?: "grid" | "row";
  /** Busca com IA: preferências que o anúncio menciona e as que não menciona */
  prefs?: { met: string[]; missing: string[] };
  /** Conteúdo extra no fim do cartão (fica clicável por cima do link do cartão) */
  footer?: React.ReactNode;
};

export function ListingCard({ listing: l, favorite = false, vitrineSlug, priority = false, showBand = true, layout = "grid", prefs, footer }: Props) {
  const href = vitrineSlug ? vitrineListingUrl(vitrineSlug, l) : listingUrl(l);
  const cover = mediaUrl(l.cover_path);
  const isRow = layout === "row";

  return (
    <article
      data-listing-id={l.id}
      className={`group relative overflow-hidden rounded-xl border bg-white transition hover:border-brand-300 hover:shadow-[0_2px_10px_rgb(30_27_22/0.08)] ${
        showBand && l.active_boost === "topo" ? "border-brand-800" : showBand && l.active_boost === "destaque" ? "border-accent-400" : "border-line"
      } ${isRow ? "sm:flex" : ""}`}
    >
      <div className={`relative aspect-[3/2] bg-surface ${isRow ? "sm:aspect-auto sm:w-80 sm:shrink-0" : ""}`}>
        {cover ? (
          <Image
            src={cover}
            alt={`${PROPERTY_TYPE_LABEL[l.property_type]} em ${l.neighborhood_name}`}
            fill
            sizes={isRow ? "(min-width: 640px) 320px, 100vw" : "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"}
            className="object-cover"
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted">Sem fotos</div>
        )}
        <div className="absolute left-3 top-3 flex flex-wrap gap-1">
          {showBand && <BandBadge band={l.active_boost} />}
          {l.is_sample && <SampleBadge />}
        </div>
        <FavoriteButton listingId={l.id} initial={favorite} className="absolute right-3 top-3 z-10" />
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="text-xl font-semibold tracking-tight text-ink">
          {formatBRL(l.price_cents)}
          {l.purpose === "rent" && <span className="text-sm font-medium text-muted">/mês</span>}
        </p>
        <PriceBadgeChip listing={l} />
        {(l.condo_fee_cents || l.iptu_cents) && (
          <p className="-mt-1 text-xs text-muted">
            {l.condo_fee_cents ? `Condomínio ${formatBRL(l.condo_fee_cents)}` : ""}
            {l.condo_fee_cents && l.iptu_cents ? " · " : ""}
            {l.iptu_cents ? `IPTU ${formatBRL(l.iptu_cents)}` : ""}
          </p>
        )}
        <h3 className="line-clamp-2 text-sm font-medium text-ink">
          <Link href={href} className="after:absolute after:inset-0 after:content-['']">
            {l.title}
          </Link>
        </h3>
        <p className="text-sm text-muted" data-field="location">
          {l.neighborhood_name}, {l.city_name}
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink" aria-label="Características">
          <li className="flex items-center gap-1"><IconArea size={16} /> {formatArea(l.area_m2)}</li>
          {l.bedrooms > 0 && <li className="flex items-center gap-1"><IconBed size={16} /> {l.bedrooms} <span className="sr-only">quartos</span></li>}
          {l.bathrooms > 0 && <li className="flex items-center gap-1"><IconBath size={16} /> {l.bathrooms} <span className="sr-only">banheiros</span></li>}
          {l.parking_spots > 0 && <li className="flex items-center gap-1"><IconCar size={16} /> {l.parking_spots} <span className="sr-only">vagas</span></li>}
        </ul>
        {prefs && (prefs.met.length > 0 || prefs.missing.length > 0) && (
          <p className="text-xs leading-relaxed" data-field="prefs">
            {prefs.met.length > 0 && (
              <span className="text-brand-700">
                <IconCheck size={13} className="mr-1 inline align-[-2px]" />
                Menciona: {prefs.met.join(", ")}
              </span>
            )}
            {prefs.met.length > 0 && prefs.missing.length > 0 && <span className="text-muted"> · </span>}
            {prefs.missing.length > 0 && <span className="text-muted">Não menciona: {prefs.missing.join(", ")}</span>}
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          <AdvertiserBadge listing={l} />
          {l.advertiser_name && <span className="truncate text-xs text-muted">{l.advertiser_name}</span>}
          {l.advertiser_kind === "broker" && <RatingSummary average={l.advertiser_rating} reviews={l.advertiser_reviews} compact />}
        </div>
        {footer && <div className="relative z-10 border-t border-line pt-3">{footer}</div>}
      </div>
    </article>
  );
}
