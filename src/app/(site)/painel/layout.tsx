import Link from "next/link";
import { getAdvertiser } from "@/lib/data/advertiser";
import { PanelNav } from "@/components/advertiser/PanelNav";

export default async function PanelLayout({ children }: LayoutProps<"/painel">) {
  const adv = await getAdvertiser();
  if (!adv?.kind) return <div className="mx-auto w-full max-w-3xl px-4 py-10">{children}</div>;

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[14rem_1fr] lg:py-10">
      <aside>
        <p className="hidden text-xs font-semibold uppercase tracking-wide text-muted lg:block">Painel</p>
        <p className="mb-3 hidden truncate font-semibold lg:block">{adv.displayName}</p>
        <PanelNav kind={adv.kind} showTeam={!!adv.broker?.agency_id} />
        {adv.kind === "broker" && adv.broker?.creci_status === "approved" && (
          <Link href={`/c/${adv.broker.slug}`} className="mt-4 hidden text-sm font-semibold text-brand-700 underline lg:block">Ver minha vitrine</Link>
        )}
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
