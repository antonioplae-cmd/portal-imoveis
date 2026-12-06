import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdvertiser } from "@/lib/data/advertiser";
import { getOwnListing } from "@/lib/data/my-listings";
import { missingSteps, WIZARD_STEPS } from "@/lib/domain/listing";
import { StepNav } from "@/components/listing-form/StepNav";
import { LISTING_STATUS_LABEL } from "@/components/listing-form/status";

export default async function EditListingLayout({ children, params }: LayoutProps<"/painel/imoveis/[id]/editar">) {
  await requireAdvertiser();
  const { id } = await params;
  const listing = await getOwnListing(id);
  if (!listing) notFound();
  const missing = missingSteps(listing);

  return (
    <div className="max-w-3xl">
      <Link href="/painel/imoveis" className="text-sm text-brand-700 underline">Meus imóveis</Link>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold">{listing.title ?? "Novo anúncio"}</h1>
        <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold">{LISTING_STATUS_LABEL[listing.status]}</span>
      </div>
      {listing.paused_reason === "moderation" && listing.moderation_note && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          <strong>Ajustes pedidos pela revisão:</strong> {listing.moderation_note} Depois de corrigir, envie de novo na etapa Revisar.
        </p>
      )}
      <StepNav
        id={id}
        steps={WIZARD_STEPS.map((s) => ({ ...s, done: s.key === "tipo" || (s.key !== "revisar" && !missing.includes(s.key)) }))}
      />
      <div className="mt-6">{children}</div>
    </div>
  );
}
