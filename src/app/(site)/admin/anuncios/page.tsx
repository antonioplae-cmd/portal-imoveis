import Image from "next/image";
import { createAdminClient } from "@/lib/supabase/admin";
import { PROPERTY_TYPE_LABEL, PURPOSE_LABEL, type PropertyType, type ListingPurpose } from "@/lib/domain/types";
import { formatArea, formatBRL } from "@/lib/format";
import { mediaUrl } from "@/lib/urls";
import { moderateListing } from "../actions";
import { inputClass } from "@/components/forms/ui";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  title: string;
  description: string;
  purpose: ListingPurpose;
  property_type: PropertyType;
  price_cents: number;
  area_m2: number;
  bedrooms: number;
  advertiser_id: string;
  advertiser_kind: string;
  updated_at: string;
  neighborhoods: { name: string } | null;
  cities: { name: string } | null;
  listing_media: { storage_path: string; position: number; kind: string }[];
  listing_private: { street: string | null; number: string | null; cep: string | null } | null;
};

export default async function ModerationQueue() {
  const db = createAdminClient();
  const { data } = await db
    .from("listings")
    .select("id, title, description, purpose, property_type, price_cents, area_m2, bedrooms, advertiser_id, advertiser_kind, updated_at, neighborhoods(name), cities(name), listing_media(storage_path, position, kind), listing_private(street, number, cep)")
    .eq("status", "pending_review")
    .order("updated_at", { ascending: true });
  const rows = (data ?? []) as unknown as Row[];
  const ids = [...new Set(rows.map((r) => r.advertiser_id))];
  const { data: owners } = ids.length ? await db.from("owners").select("profile_id, display_name").in("profile_id", ids) : { data: [] };
  const ownerName = new Map((owners ?? []).map((o) => [o.profile_id, o.display_name]));

  return (
    <div>
      <h1 className="text-2xl font-semibold">Moderação de anúncios</h1>
      <p className="mt-1 text-sm text-muted">Anúncios de proprietário passam por aqui antes de entrar no ar. Confira se fotos, texto e preço são coerentes e se não há dados de contato no texto.</p>
      {rows.length === 0 && <p className="mt-8 rounded-xl bg-surface p-6 text-center text-muted">Nenhum anúncio aguardando revisão.</p>}
      <ul className="mt-6 space-y-6">
        {rows.map((r) => {
          const photos = r.listing_media.filter((m) => m.kind === "photo").sort((a, b) => a.position - b.position);
          return (
            <li key={r.id} className="rounded-xl border border-line p-5" data-testid="moderation-item">
              <div className="flex gap-2 overflow-x-auto">
                {photos.slice(0, 6).map((p) => (
                  <Image key={p.storage_path} src={mediaUrl(p.storage_path)!} alt="" width={160} height={107} className="h-[107px] w-40 shrink-0 rounded object-cover" />
                ))}
              </div>
              <p className="mt-3 text-lg font-semibold">{r.title}</p>
              <p className="text-sm text-muted">
                {PROPERTY_TYPE_LABEL[r.property_type]} · {PURPOSE_LABEL[r.purpose]} · {formatBRL(r.price_cents)} · {formatArea(r.area_m2)} · {r.bedrooms} quartos ·{" "}
                {r.neighborhoods?.name}, {r.cities?.name}
              </p>
              <p className="text-sm text-muted">
                Anunciante: {ownerName.get(r.advertiser_id) ?? "-"} ({r.advertiser_kind === "owner" ? "proprietário" : "corretor"}) · Endereço (privado):{" "}
                {[r.listing_private?.street, r.listing_private?.number, r.listing_private?.cep].filter(Boolean).join(", ") || "-"}
              </p>
              <p className="mt-3 whitespace-pre-line text-sm">{r.description}</p>
              <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                <form action={moderateListing}>
                  <input type="hidden" name="listingId" value={r.id} />
                  <input type="hidden" name="decision" value="approve" />
                  <button className="rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800">Aprovar e publicar</button>
                </form>
                <form action={moderateListing} className="flex flex-1 flex-wrap items-end gap-2">
                  <input type="hidden" name="listingId" value={r.id} />
                  <input type="hidden" name="decision" value="reject" />
                  <label className="min-w-64 flex-1 text-sm font-medium">
                    O que precisa ser ajustado
                    <input name="reason" required className={inputClass} />
                  </label>
                  <button className="rounded-lg border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-800 hover:bg-red-50">Pedir ajustes</button>
                </form>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
