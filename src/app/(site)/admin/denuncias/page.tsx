import Image from "next/image";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { advertiserNames } from "@/lib/data/admin";
import { REPORT_REASONS, type ReportReason } from "@/lib/domain/moderation";
import { formatBRL } from "@/lib/format";
import { listingUrl, mediaUrl } from "@/lib/urls";
import { inputClass } from "@/components/forms/ui";
import { resolveListingReports } from "../moderation-actions";

export const dynamic = "force-dynamic";

type Report = {
  id: string; listing_id: string; reason: ReportReason; details: string | null; created_at: string;
  listings: { id: string; title: string; status: string; price_cents: number; purpose: "sale" | "rent"; property_type: string; bedrooms: number; advertiser_id: string; is_sample: boolean; neighborhoods: { name: string } | null } | null;
};

export default async function ReportsQueue({ searchParams }: PageProps<"/admin/denuncias">) {
  const { erro } = await searchParams;
  const db = createAdminClient();
  const { data } = await db
    .from("reports")
    .select("id, listing_id, reason, details, created_at, listings(id, title, status, price_cents, purpose, property_type, bedrooms, advertiser_id, is_sample, neighborhoods(name))")
    .eq("status", "open")
    .order("created_at", { ascending: true })
    .limit(500);
  const reports = (data ?? []) as unknown as Report[];
  // Agrupa por anúncio; mais denúncias primeiro
  const grouped = new Map<string, Report[]>();
  for (const r of reports) grouped.set(r.listing_id, [...(grouped.get(r.listing_id) ?? []), r]);
  const groups = [...grouped.values()].sort((a, b) => b.length - a.length);
  const names = await advertiserNames(reports.map((r) => r.listings?.advertiser_id ?? "").filter(Boolean));
  const ids = groups.map((g) => g[0].listing_id);
  const { data: covers } = ids.length
    ? await db.from("listing_media").select("listing_id, storage_path").in("listing_id", ids).eq("kind", "photo").eq("position", 0)
    : { data: [] };
  const coverOf = new Map((covers ?? []).map((c) => [c.listing_id, c.storage_path]));

  return (
    <div>
      <h1 className="text-2xl font-semibold">Denúncias de anúncios</h1>
      <p className="mt-1 text-sm text-muted">
        Agrupadas por anúncio, as mais denunciadas primeiro. Pausar tira o anúncio do ar e avisa o anunciante, que corrige e reenvia para revisão.
      </p>
      {erro === "motivo" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">Para pausar, escreva o motivo que o anunciante vai ler.</p>}
      {groups.length === 0 && <p className="mt-8 rounded-xl bg-surface p-6 text-center text-muted">Nenhuma denúncia aberta.</p>}
      <ul className="mt-6 space-y-5">
        {groups.map((g) => {
          const l = g[0].listings;
          if (!l) return null;
          return (
            <li key={l.id} className="rounded-xl border border-line p-5" data-testid="report-group">
              <div className="flex flex-wrap gap-4">
                {coverOf.get(l.id) && <Image src={mediaUrl(coverOf.get(l.id))!} alt="" width={160} height={107} className="h-[107px] w-40 rounded object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    <Link href={listingUrl({ id: l.id, property_type: l.property_type as never, bedrooms: l.bedrooms, neighborhood_name: l.neighborhoods?.name ?? "", purpose: l.purpose })} className="hover:underline" target="_blank">{l.title}</Link>
                  </p>
                  <p className="text-sm text-muted">
                    {formatBRL(l.price_cents)} · {names.get(l.advertiser_id) ?? "-"} · código {l.id.slice(0, 8).toUpperCase()} · {l.status === "active" ? "no ar" : l.status}
                    {l.is_sample && " · exemplo"}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-red-800">{g.length} {g.length === 1 ? "denúncia" : "denúncias"}</p>
                </div>
              </div>
              <ul className="mt-3 space-y-2 text-sm">
                {g.map((r) => (
                  <li key={r.id} className="rounded-lg bg-surface p-3">
                    <strong>{REPORT_REASONS[r.reason]}</strong> · {new Date(r.created_at).toLocaleDateString("pt-BR")}
                    {r.details && <p className="mt-1 text-muted">&quot;{r.details}&quot;</p>}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                <form action={resolveListingReports} className="flex flex-1 flex-wrap items-end gap-2">
                  <input type="hidden" name="listingId" value={l.id} />
                  <input type="hidden" name="decision" value="pause" />
                  <label className="min-w-64 flex-1 text-sm font-medium">
                    Motivo (o anunciante lê)
                    <input name="note" required maxLength={500} placeholder="Ex.: o imóvel já foi vendido; atualize ou encerre o anúncio" className={inputClass} />
                  </label>
                  <button className="rounded-lg bg-red-800 px-4 py-2.5 text-sm font-semibold text-white">Pausar anúncio</button>
                </form>
                <form action={resolveListingReports}>
                  <input type="hidden" name="listingId" value={l.id} />
                  <input type="hidden" name="decision" value="dismiss" />
                  <button className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold hover:bg-surface">Descartar denúncias</button>
                </form>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
