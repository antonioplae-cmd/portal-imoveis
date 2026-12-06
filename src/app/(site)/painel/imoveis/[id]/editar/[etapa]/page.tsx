import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdvertiser, advertiserSummary, publishBlocker } from "@/lib/data/advertiser";
import { getOwnListing } from "@/lib/data/my-listings";
import { getCities, parsePoint } from "@/lib/data/listings";
import { createClient } from "@/lib/supabase/server";
import { isWizardStep, missingSteps } from "@/lib/domain/listing";
import { DetailsStep, LocationStep, PriceStep, TextStep, TypeStep } from "@/components/listing-form/Steps";
import { PhotoManager } from "@/components/listing-form/PhotoManager";
import { VideoManager } from "@/components/listing-form/VideoManager";
import { ReviewStep } from "@/components/listing-form/ReviewStep";

export default async function EditStepPage({ params }: PageProps<"/painel/imoveis/[id]/editar/[etapa]">) {
  const adv = await requireAdvertiser();
  const { id, etapa } = await params;
  if (!isWizardStep(etapa)) notFound();
  const listing = await getOwnListing(id);
  if (!listing) notFound();

  switch (etapa) {
    case "tipo":
      return <TypeStep listing={listing} />;
    case "local": {
      const supabase = await createClient();
      const [cities, { data: hoods }] = await Promise.all([
        getCities(),
        supabase.from("neighborhoods").select("id, name, city_id, center").order("name"),
      ]);
      return (
        <LocationStep
          listing={listing}
          cities={cities.map((c) => ({ id: c.id, name: c.name, uf: c.uf, lat: c.lat, lng: c.lng }))}
          neighborhoods={(hoods ?? []).map((h) => {
            const p = parsePoint(h.center);
            return { id: h.id, name: h.name, city_id: h.city_id, lat: p?.[1] ?? null, lng: p?.[0] ?? null };
          })}
        />
      );
    }
    case "detalhes":
      return <DetailsStep listing={listing} />;
    case "fotos":
      return (
        <div>
          <PhotoManager listingId={id} userId={adv.user.id} photos={listing.media.filter((m) => m.kind === "photo")} />
          <VideoManager
            listingId={id}
            userId={adv.user.id}
            video={listing.media.find((m) => m.kind === "video") ?? null}
            inFeed={!!(await advertiserSummary()).plan?.feed_videos}
          />
          <div className="mt-6 flex gap-2">
            <Link href={`/painel/imoveis/${id}/editar/detalhes`} className="inline-flex items-center rounded-lg border border-line px-4 py-2.5 text-sm font-semibold hover:bg-surface">Voltar</Link>
            <Link href={`/painel/imoveis/${id}/editar/preco`} className="inline-flex items-center rounded-lg bg-brand-900 px-5 py-2.5 font-semibold text-white hover:bg-brand-800">Continuar</Link>
          </div>
        </div>
      );
    case "preco":
      return <PriceStep listing={listing} />;
    case "texto":
      return <TextStep listing={listing} />;
    case "revisar":
      return <ReviewStep listing={listing} missing={missingSteps(listing)} blocker={publishBlocker(adv)} summary={await advertiserSummary()} />;
  }
}
