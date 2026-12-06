import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { advertiserSummary, publishBlocker, requireAdvertiser } from "@/lib/data/advertiser";
import { myListings } from "@/lib/data/my-listings";
import { formatBRL } from "@/lib/format";
import { listingUrl, mediaUrl } from "@/lib/urls";
import { ListingRowActions } from "@/components/listing-form/ListingActions";
import { LISTING_STATUS_LABEL, PAUSED_REASON_LABEL } from "@/components/listing-form/status";
import { BandBadge } from "@/components/listing/Badges";
import { primaryButton } from "@/components/forms/ui";

export const metadata: Metadata = { title: "Meus imóveis", robots: { index: false } };

const FILTERS = [
  { key: "", label: "Todos" },
  { key: "active", label: "No ar" },
  { key: "draft", label: "Rascunhos" },
  { key: "pending_review", label: "Em revisão" },
  { key: "paused", label: "Pausados" },
  { key: "closed", label: "Vendidos/alugados" },
];

const STATUS_STYLE: Record<string, string> = {
  active: "bg-brand-50 text-brand-900",
  draft: "bg-surface text-muted",
  pending_review: "bg-amber-50 text-amber-900",
  paused: "bg-red-50 text-red-800",
  sold: "bg-surface text-muted",
  rented: "bg-surface text-muted",
};

function msUntil(iso: string): number {
  return new Date(iso).getTime() - Date.now();
}

export default async function MyListingsPage({ searchParams }: PageProps<"/painel/imoveis">) {
  const adv = await requireAdvertiser();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const [all, summary] = await Promise.all([myListings(adv.user.id), advertiserSummary()]);
  const listings = all.filter((l) => !status || (status === "closed" ? ["sold", "rented"].includes(l.status) : l.status === status));
  const plan = summary.plan;
  const canBoost = !!plan && plan.weekly_boosts > summary.boosts_used && plan.boost_band !== "none";
  const blocker = publishBlocker(adv);

  const limitPaused = all.filter((l) => l.status === "paused" && l.paused_reason === "plan_limit").length;

  return (
    <div className="space-y-5">
      {sp.limite === "ok" && <p role="status" className="rounded-lg bg-brand-50 px-4 py-3 text-brand-900">Escolha salva.</p>}
      {limitPaused > 0 && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {limitPaused === 1 ? "1 anúncio está pausado" : `${limitPaused} anúncios estão pausados`} porque passaram do limite do plano.{" "}
          <Link href="/painel/assinatura/limite" className="font-semibold underline">Escolher quais ficam no ar</Link> ou{" "}
          <Link href="/painel/assinatura" className="font-semibold underline">trocar de plano</Link>.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{adv.kind === "owner" ? "Meu imóvel" : "Meus imóveis"}</h1>
        <Link href="/painel/imoveis/novo" className={primaryButton}>Cadastrar imóvel</Link>
      </div>
      <p className="text-sm text-muted">
        {plan ? (
          <>
            Plano <strong className="text-ink">{plan.name}</strong>: {summary.active_listings}
            {plan.max_active_listings ? ` de ${plan.max_active_listings}` : ""} anúncios ativos
            {plan.weekly_boosts > 0 && ` · ${summary.boosts_used} de ${plan.weekly_boosts} destaques usados nesta semana (renova na segunda)`}
          </>
        ) : (
          "Sem plano ativo."
        )}{" "}
        · Anúncios precisam de confirmação de disponibilidade a cada 30 dias.
      </p>
      {blocker && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{blocker}</p>}

      <nav aria-label="Filtrar por status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key ? `/painel/imoveis?status=${f.key}` : "/painel/imoveis"} aria-current={status === f.key ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm ${status === f.key ? "bg-brand-900 font-semibold text-white" : "bg-surface"}`}>
            {f.label}
          </Link>
        ))}
      </nav>

      {listings.length === 0 ? (
        <div className="rounded-xl bg-surface p-8 text-center">
          <p className="font-semibold">{all.length ? "Nenhum anúncio com este filtro." : "Você ainda não cadastrou nenhum imóvel."}</p>
          {!all.length && <Link href="/painel/imoveis/novo" className={primaryButton + " mt-4"}>Cadastrar o primeiro</Link>}
        </div>
      ) : (
        <ul className="space-y-3">
          {listings.map((l) => {
            const cover = l.media.find((m) => m.kind === "photo");
            const boosted = !!l.boost_until && msUntil(l.boost_until) > 0;
            const expiresInDays = l.expires_at ? Math.ceil(msUntil(l.expires_at) / 86400_000) : null;
            const url = l.neighborhood ? listingUrl({ id: l.id, property_type: l.property_type, bedrooms: l.bedrooms, purpose: l.purpose, neighborhood_name: l.neighborhood.name }) : null;
            return (
              <li key={l.id} className="flex flex-col gap-4 rounded-xl border border-line p-4 sm:flex-row" data-testid="my-listing">
                <div className="relative aspect-[3/2] w-full shrink-0 overflow-hidden rounded-lg bg-surface sm:w-44">
                  {cover ? <Image src={mediaUrl(cover.storage_path)!} alt="" fill sizes="176px" className="object-cover" /> : <span className="grid h-full place-items-center text-xs text-muted">Sem fotos</span>}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[l.status] ?? ""}`}>{LISTING_STATUS_LABEL[l.status]}</span>
                    {boosted && <BandBadge band={l.boost_band} />}
                    {l.status === "paused" && l.paused_reason && <span className="text-xs text-red-800">{PAUSED_REASON_LABEL[l.paused_reason]}</span>}
                    {l.is_sample && <span className="text-xs text-muted">exemplo</span>}
                  </div>
                  <p className="truncate font-semibold">
                    {l.status === "active" && url ? <Link href={url} className="hover:underline">{l.title}</Link> : (l.title ?? "Rascunho sem título")}
                  </p>
                  <p className="text-sm text-muted">
                    {l.price_cents ? formatBRL(l.price_cents) : "Sem preço"}
                    {l.neighborhood && ` · ${l.neighborhood.name}`} · {l.photo_count} fotos
                    {l.status === "active" && expiresInDays !== null && ` · ${expiresInDays <= 0 ? "expira hoje" : `confirmar em ${expiresInDays} dias`}`}
                    {boosted && ` · destaque até ${new Date(l.boost_until!).toLocaleDateString("pt-BR")}`}
                  </p>
                  <ListingRowActions id={l.id} status={l.status} pausedReason={l.paused_reason} purpose={l.purpose} boosted={boosted} canBoost={canBoost} expiresInDays={expiresInDays} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
