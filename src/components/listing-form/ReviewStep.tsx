import Image from "next/image";
import Link from "next/link";
import type { OwnListing } from "@/lib/data/my-listings";
import type { AdvertiserSummary } from "@/lib/data/advertiser";
import { WIZARD_STEPS, type WizardStep } from "@/lib/domain/listing";
import { PROPERTY_TYPE_LABEL, PURPOSE_LABEL } from "@/lib/domain/types";
import { formatArea, formatBRL } from "@/lib/format";
import { mediaUrl, listingUrl } from "@/lib/urls";
import { PublishButton } from "./ListingActions";

export function ReviewStep({ listing: l, missing, blocker, summary }: { listing: OwnListing; missing: WizardStep[]; blocker: string | null; summary: AdvertiserSummary }) {
  const cover = l.media.find((m) => m.kind === "photo");
  const canPublish = (l.status === "draft" || l.status === "paused") && missing.length === 0;
  const plan = summary.plan;
  const atLimit = plan?.max_active_listings != null && summary.active_listings >= plan.max_active_listings && !["active", "pending_review"].includes(l.status);

  return (
    <div className="space-y-6">
      <article className="overflow-hidden rounded-xl border border-line">
        {cover && <Image src={mediaUrl(cover.storage_path)!} alt="" width={800} height={533} className="aspect-[3/2] w-full object-cover" />}
        <div className="space-y-2 p-5">
          <p className="text-2xl font-bold">
            {l.price_cents ? formatBRL(l.price_cents) : "Preço não informado"}
            {l.purpose === "rent" && <span className="text-sm font-medium text-muted">/mês</span>}
          </p>
          <h2 className="font-semibold">{l.title ?? "Sem título"}</h2>
          <p className="text-sm text-muted">
            {PROPERTY_TYPE_LABEL[l.property_type]} · {PURPOSE_LABEL[l.purpose]}
            {l.area_m2 ? ` · ${formatArea(Number(l.area_m2))}` : ""} · {l.bedrooms} quartos · {l.bathrooms} banheiros · {l.parking_spots} vagas
          </p>
          <p className="text-sm text-muted">{l.neighborhood ? `${l.neighborhood.name}, ${l.city?.name}` : "Localização não informada"} · {l.show_exact_address ? "ponto exato no mapa" : "localização aproximada"}</p>
          <p className="line-clamp-4 whitespace-pre-line text-sm">{l.description}</p>
        </div>
      </article>

      {missing.length > 0 && (
        <div role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Falta completar:</p>
          <ul className="mt-1 list-inside list-disc">
            {missing.map((m) => (
              <li key={m}><Link href={`/painel/imoveis/${l.id}/editar/${m}`} className="underline">{WIZARD_STEPS.find((s) => s.key === m)?.label}</Link></li>
            ))}
          </ul>
        </div>
      )}

      {l.status === "active" && (
        <p className="rounded-lg bg-brand-50 p-4 text-sm text-brand-900">
          Este anúncio está no ar. As alterações já aparecem para os visitantes. <Link href={listingUrl({ id: l.id, property_type: l.property_type, bedrooms: l.bedrooms, purpose: l.purpose, neighborhood_name: l.neighborhood?.name ?? "" })} className="font-semibold underline">Ver anúncio</Link>
        </p>
      )}
      {l.status === "pending_review" && <p className="rounded-lg bg-surface p-4 text-sm">Em revisão. Avisaremos por e-mail quando estiver no ar.</p>}

      {(l.status === "draft" || l.status === "paused") && (
        <div className="space-y-3">
          {blocker && <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">{blocker}</p>}
          {atLimit && (
            <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
              Você está no limite do plano {plan?.name} ({plan?.max_active_listings} anúncios ativos). Pause outro anúncio para publicar este.
            </p>
          )}
          <PublishButton id={l.id} disabled={!canPublish || !!blocker || atLimit} owner={l.advertiser_kind === "owner"} />
        </div>
      )}
    </div>
  );
}
