import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { VISIT_ERRORS, VISIT_STATUS_LABEL, type VisitStatus } from "@/lib/domain/visits";
import { formatVisitTime } from "@/lib/visits/format";
import { listingUrl } from "@/lib/urls";
import { ReviewForm } from "@/components/visits/ReviewForm";
import { cancelMyVisit } from "./actions";

export const metadata: Metadata = { title: "Minhas visitas", robots: { index: false } };

type Visit = { id: string; listing_id: string; advertiser_id: string; scheduled_at: string; status: VisitStatus; visitor_note: string | null; response_note: string | null };
type ListingRow = { id: string; title: string; purpose: "sale" | "rent"; property_type: import("@/lib/domain/types").PropertyType; bedrooms: number; neighborhood_slug: string; city_slug: string; neighborhood_name: string; city_name: string; advertiser_name: string | null; advertiser_kind: string; broker_slug: string | null; broker_verified: boolean };

export default async function MyVisitsPage({ searchParams }: PageProps<"/conta/visitas">) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta/visitas");
  const { pedido, erro } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("visits")
    .select("id, listing_id, advertiser_id, scheduled_at, status, visitor_note, response_note")
    .eq("visitor_id", user.id)
    .order("scheduled_at", { ascending: false })
    .limit(100);
  const visits = (data ?? []) as Visit[];
  const db = createAdminClient();
  const listingIds = [...new Set(visits.map((v) => v.listing_id))];
  // Título e anunciante mesmo se o anúncio já saiu do ar
  const { data: cards } = listingIds.length
    ? await db.from("listing_cards").select("id, title, purpose, property_type, bedrooms, neighborhood_slug, city_slug, neighborhood_name, city_name, advertiser_name, advertiser_kind, broker_slug, broker_verified").in("id", listingIds)
    : { data: [] };
  const byId = new Map(((cards ?? []) as ListingRow[]).map((c) => [c.id, c]));
  // Endereço exato só para visitas confirmadas
  const confirmedIds = visits.filter((v) => v.status === "confirmed").map((v) => v.listing_id);
  const { data: addresses } = confirmedIds.length ? await db.from("listing_private").select("listing_id, street, number, complement").in("listing_id", confirmedIds) : { data: [] };
  const addressOf = new Map((addresses ?? []).map((a) => [a.listing_id, [a.street, a.number, a.complement].filter(Boolean).join(", ")]));

  // Quem pode ser avaliado e as avaliações já feitas
  const brokerIds = [...new Set(visits.filter((v) => byId.get(v.listing_id)?.advertiser_kind === "broker").map((v) => v.advertiser_id))];
  const eligible = new Set<string>();
  for (const b of brokerIds) {
    const { data: ok } = await supabase.rpc("can_review_broker", { p_broker: b });
    if (ok) eligible.add(b);
  }
  const { data: mine } = brokerIds.length ? await supabase.from("broker_reviews").select("broker_id, rating, comment, status").eq("reviewer_id", user.id).in("broker_id", brokerIds) : { data: [] };
  const myReview = new Map((mine ?? []).map((r) => [r.broker_id, r]));
  const reviewShown = new Set<string>();

  const now = new Date().getTime(); // Server Component: uma vez por requisição
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-medium">Minhas visitas</h1>
      <p className="mt-1 text-sm text-muted"><Link href="/conta/verificacao" className="underline">Minha verificação</Link></p>
      {pedido && <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-brand-900">Pedido enviado. Avisamos por e-mail quando o anunciante responder.</p>}
      {typeof erro === "string" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{VISIT_ERRORS[erro] ?? "Não foi possível mudar a visita."}</p>}

      {visits.length === 0 ? (
        <p className="mt-8 rounded-xl bg-surface p-6 text-center text-muted">Nenhuma visita ainda. Na página de um imóvel, use &quot;Agendar visita&quot;.</p>
      ) : (
        <ul className="mt-6 space-y-4" data-testid="my-visits">
          {visits.map((v) => {
            const l = byId.get(v.listing_id);
            const open = (v.status === "requested" || v.status === "awaiting_owner" || v.status === "confirmed") && new Date(v.scheduled_at).getTime() > now;
            const canReview = l?.advertiser_kind === "broker" && l.broker_verified && eligible.has(v.advertiser_id) && !reviewShown.has(v.advertiser_id) && myReview.get(v.advertiser_id)?.status !== "removed";
            if (canReview) reviewShown.add(v.advertiser_id);
            return (
              <li key={v.id} className="rounded-xl border border-line bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{l ? <Link href={listingUrl(l)} className="hover:underline">{l.title}</Link> : "Anúncio fora do ar"}</p>
                    <p className="text-sm text-muted">{l ? `${l.neighborhood_name}, ${l.city_name} · ${l.advertiser_name}` : ""}</p>
                    <p className="mt-1 text-sm"><strong>{formatVisitTime(v.scheduled_at)}</strong> · <span data-testid="visit-status">{VISIT_STATUS_LABEL[v.status]}</span></p>
                    {v.status === "awaiting_owner" && <p className="mt-1 text-sm text-muted">O corretor aceitou. Falta o proprietário do imóvel autorizar o horário; avisamos por e-mail.</p>}
                    {v.status === "confirmed" && addressOf.get(v.listing_id) && <p className="mt-1 text-sm">Endereço: {addressOf.get(v.listing_id)}</p>}
                    {v.response_note && <p className="mt-1 text-sm text-muted">Recado do anunciante: {v.response_note}</p>}
                  </div>
                  {open && (
                    <form action={cancelMyVisit}>
                      <input type="hidden" name="id" value={v.id} />
                      <button className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-surface">Cancelar</button>
                    </form>
                  )}
                </div>
                {canReview && (
                  <div className="mt-4 border-t border-line pt-4">
                    <ReviewForm brokerId={v.advertiser_id} brokerName={l!.advertiser_name ?? "o corretor"} current={myReview.get(v.advertiser_id) ?? undefined} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
