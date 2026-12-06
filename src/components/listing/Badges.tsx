import { IconShield } from "@/components/ui/icons";
import type { ListingCard } from "@/lib/domain/types";

export function BandBadge({ band }: { band: ListingCard["active_boost"] }) {
  if (band === "topo")
    return <span className="rounded bg-brand-900 px-2 py-0.5 text-xs font-medium text-paper">Topo</span>;
  if (band === "destaque")
    return <span className="rounded bg-accent-300 px-2 py-0.5 text-xs font-medium text-ink">Destaque</span>;
  return null;
}

export function AdvertiserBadge({ listing }: { listing: Pick<ListingCard, "advertiser_kind" | "broker_verified"> }) {
  if (listing.advertiser_kind === "owner") {
    return <span className="rounded bg-surface px-2 py-0.5 text-xs font-medium text-brand-800">Direto com o proprietário</span>;
  }
  if (listing.broker_verified) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-700">
        <IconShield size={14} /> Corretor verificado
      </span>
    );
  }
  return null;
}

export function SampleBadge() {
  return <span className="rounded bg-paper/95 px-2 py-0.5 text-xs font-medium text-ink">Exemplo</span>;
}
