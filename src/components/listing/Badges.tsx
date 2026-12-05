import { IconShield } from "@/components/ui/icons";
import type { ListingCard } from "@/lib/domain/types";

export function BandBadge({ band }: { band: ListingCard["active_boost"] }) {
  if (band === "topo")
    return <span className="rounded-md bg-brand-900 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">Topo</span>;
  if (band === "destaque")
    return <span className="rounded-md bg-accent-300 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-ink">Destaque</span>;
  return null;
}

export function AdvertiserBadge({ listing }: { listing: Pick<ListingCard, "advertiser_kind" | "broker_verified"> }) {
  if (listing.advertiser_kind === "owner") {
    return <span className="rounded-md bg-surface px-2 py-0.5 text-xs font-semibold text-brand-800 ring-1 ring-line">Direto com o proprietário</span>;
  }
  if (listing.broker_verified) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">
        <IconShield size={14} /> Corretor verificado
      </span>
    );
  }
  return null;
}

export function SampleBadge() {
  return <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">EXEMPLO</span>;
}
