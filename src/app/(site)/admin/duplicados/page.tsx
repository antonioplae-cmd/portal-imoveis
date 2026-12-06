import Image from "next/image";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { advertiserNames } from "@/lib/data/admin";
import { DUPLICATE_REASON_LABEL } from "@/lib/domain/moderation";
import { formatArea, formatBRL } from "@/lib/format";
import { listingUrl, mediaUrl } from "@/lib/urls";
import { resolveDuplicate } from "../moderation-actions";

export const dynamic = "force-dynamic";

type Listing = {
  id: string; title: string; status: string; price_cents: number; area_m2: number; bedrooms: number; purpose: "sale" | "rent"; property_type: string;
  advertiser_id: string; published_at: string | null; created_at: string; is_sample: boolean;
  neighborhoods: { name: string } | null;
  listing_private: { street: string | null; number: string | null; address_normalized: string | null } | null;
  listing_media: { storage_path: string; position: number; kind: string }[];
};

const SELECT = "id, title, status, price_cents, area_m2, bedrooms, purpose, property_type, advertiser_id, published_at, created_at, is_sample, neighborhoods(name), listing_private(street, number, address_normalized), listing_media(storage_path, position, kind)";

export default async function DuplicatesQueue() {
  const db = createAdminClient();
  const { data: flags } = await db.from("duplicate_flags").select("id, listing_id, other_listing_id, reason, score, created_at").eq("status", "open").order("score", { ascending: false }).limit(100);
  const ids = [...new Set((flags ?? []).flatMap((f) => [f.listing_id, f.other_listing_id]))];
  const { data: listings } = ids.length ? await db.from("listings").select(SELECT).in("id", ids) : { data: [] };
  const byId = new Map(((listings ?? []) as unknown as Listing[]).map((l) => [l.id, l]));
  const names = await advertiserNames(((listings ?? []) as unknown as Listing[]).map((l) => l.advertiser_id));

  return (
    <div>
      <h1 className="text-2xl font-semibold">Suspeitas de anúncio duplicado</h1>
      <p className="mt-1 text-sm text-muted">
        Encontradas ao publicar: mesmo endereço com área e quartos parecidos, ou fotos quase iguais. Nada sai do ar sozinho: compare e decida.
      </p>
      {(flags ?? []).length === 0 && <p className="mt-8 rounded-xl bg-surface p-6 text-center text-muted">Nenhuma suspeita aberta.</p>}
      <ul className="mt-6 space-y-6">
        {(flags ?? []).map((f) => {
          const pair = [byId.get(f.other_listing_id), byId.get(f.listing_id)].filter((l): l is Listing => !!l);
          if (pair.length < 2) return null;
          return (
            <li key={f.id} className="rounded-xl border border-line p-5" data-testid="duplicate-item">
              <p className="text-sm">
                <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">{DUPLICATE_REASON_LABEL[f.reason] ?? f.reason}</span>
                <span className="ml-2 text-muted">semelhança {Math.round(Number(f.score))}%</span>
              </p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {pair.map((l, i) => {
                  const cover = l.listing_media.filter((m) => m.kind === "photo").sort((a, b) => a.position - b.position)[0];
                  return (
                    <div key={l.id} className="rounded-lg bg-surface p-3 text-sm">
                      <p className="text-xs font-semibold uppercase text-muted">{i === 0 ? "Publicado antes" : "Mais recente"}</p>
                      {cover && <Image src={mediaUrl(cover.storage_path)!} alt="" width={400} height={267} className="mt-2 aspect-[3/2] w-full rounded object-cover" />}
                      <p className="mt-2 font-semibold">
                        <Link href={listingUrl({ id: l.id, property_type: l.property_type as never, bedrooms: l.bedrooms, neighborhood_name: l.neighborhoods?.name ?? "", purpose: l.purpose })} target="_blank" className="hover:underline">{l.title}</Link>
                      </p>
                      <p className="text-muted">{formatBRL(l.price_cents)} · {formatArea(Number(l.area_m2))} · {l.bedrooms} quartos</p>
                      <p className="text-muted">Endereço (privado): {[l.listing_private?.street, l.listing_private?.number].filter(Boolean).join(", ") || "-"}</p>
                      <p className="text-muted">{names.get(l.advertiser_id) ?? "-"} · código {l.id.slice(0, 8).toUpperCase()} · {l.status === "active" ? "no ar" : l.status}{l.is_sample ? " · exemplo" : ""}</p>
                      <form action={resolveDuplicate} className="mt-3">
                        <input type="hidden" name="flagId" value={f.id} />
                        <input type="hidden" name="decision" value="pause" />
                        <input type="hidden" name="pauseListingId" value={l.id} />
                        <button className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-50">Pausar este anúncio</button>
                      </form>
                    </div>
                  );
                })}
              </div>
              <form action={resolveDuplicate} className="mt-4 border-t border-line pt-4">
                <input type="hidden" name="flagId" value={f.id} />
                <input type="hidden" name="decision" value="dismiss" />
                <button className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-surface">Não é duplicado</button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
