import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { getListing } from "@/lib/data/listings";
import { comparables, getInvestorPlan, hasAiAnalysis, hasExport, priceEval } from "@/lib/data/investor";
import { createAdminClient } from "@/lib/supabase/admin";
import { bucketLabel, estimatedRange, priceBadge } from "@/lib/domain/price-badge";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { formatArea, formatBRL, formatDate } from "@/lib/format";
import { listingUrl } from "@/lib/urls";
import type { PriceAnalysis } from "@/lib/ai/price-analysis";
import { INVESTOR_DISCLAIMER, InvestorPaywall } from "@/components/investor/InvestorPaywall";
import { AnalysisPanel } from "@/components/investor/AnalysisPanel";
import { PrintButton } from "@/components/investor/PrintButton";
import { RULES } from "@/config/rules";

export const metadata: Metadata = { title: "Análise de preço", robots: { index: false } };

const brl = (reais: number) => formatBRL(Math.round(reais * 100));
const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export default async function AnalysisPage({ params }: PageProps<"/investidor/imovel/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=/investidor/imovel/${id}`);
  const plan = await getInvestorPlan();
  if (!plan) return <InvestorPaywall feature="Análise de preço" />;

  const [l, ev] = await Promise.all([getListing(id), priceEval(id)]);
  if (!l || l.status !== "active") notFound();
  const comps = await comparables(id, 12);
  const badge = priceBadge({ ratio: ev?.ratio, comparables: ev?.comparables, medianPerM2: ev?.median_price_per_m2 });
  const range = ev ? estimatedRange(Number(l.area_m2), ev.p25_price_per_m2, ev.p75_price_per_m2) : null;
  const ppm2 = Number(l.price_per_m2);

  let cached: PriceAnalysis | null = null;
  if (hasAiAnalysis(plan)) {
    const { data } = await createAdminClient().from("listing_ai_analyses").select("content, ratio").eq("listing_id", id).maybeSingle();
    if (data && ev && Number(data.ratio) === ev.ratio) cached = JSON.parse(data.content) as PriceAnalysis;
  }

  // Régua: da menor à maior referência, com folga
  const scale = ev?.p25_price_per_m2 != null && ev.p75_price_per_m2 != null && ev.median_price_per_m2 != null
    ? (() => {
        const lo = Math.min(ev.p25_price_per_m2!, ppm2) * 0.9;
        const hi = Math.max(ev.p75_price_per_m2!, ppm2) * 1.1;
        const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
        return { at, p25: ev.p25_price_per_m2!, p75: ev.p75_price_per_m2!, median: ev.median_price_per_m2! };
      })()
    : null;

  return (
    <article className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted">Análise de preço · {PROPERTY_TYPE_LABEL[l.property_type]} · {l.neighborhood_name}, {l.city_name}</p>
          <h1 className="mt-1 text-3xl font-medium">{l.title}</h1>
          <p className="mt-2 text-sm text-muted">
            {formatBRL(l.price_cents)}{l.purpose === "rent" ? "/mês" : ""} · {formatArea(Number(l.area_m2))} · {l.bedrooms} quartos ·{" "}
            <Link href={listingUrl(l)} className="underline print:no-underline">ver anúncio</Link>
          </p>
        </div>
        {hasExport(plan) && <PrintButton />}
      </header>

      {!badge || !ev ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-sm text-muted">
          Ainda não há imóveis parecidos suficientes no bairro para comparar (precisamos de pelo menos {RULES.priceBadge.minComparables}).
        </p>
      ) : (
        <>
          <section aria-labelledby="numeros" className="rounded-xl border border-line bg-white p-5">
            <h2 id="numeros" className="sr-only">Números</h2>
            <dl className="grid gap-5 sm:grid-cols-4">
              <div><dt className="text-xs text-muted">Este imóvel</dt><dd className="mt-1 text-xl font-semibold">{brl(ppm2)}/m²</dd></div>
              <div><dt className="text-xs text-muted">Mediana dos parecidos</dt><dd className="mt-1 text-xl font-semibold">{brl(badge.medianPerM2)}/m²</dd></div>
              <div>
                <dt className="text-xs text-muted">Diferença</dt>
                <dd className={`mt-1 text-xl font-semibold ${badge.kind === "below" ? "text-brand-700" : ""}`}>{pct(badge.diffPct)} · {badge.label.toLowerCase()}</dd>
              </div>
              <div><dt className="text-xs text-muted">Comparáveis</dt><dd className="mt-1 text-xl font-semibold">{badge.comparables}</dd></div>
            </dl>

            {scale && (
              <figure className="mt-6">
                <div className="relative h-14" aria-hidden>
                  <div className="absolute inset-x-0 top-6 h-1.5 rounded bg-surface" />
                  <div className="absolute top-6 h-1.5 rounded bg-brand-200" style={{ left: scale.at(scale.p25), width: `calc(${scale.at(scale.p75)} - ${scale.at(scale.p25)})` }} />
                  <div className="absolute top-4 h-5 w-0.5 bg-brand-900" style={{ left: scale.at(scale.median) }} />
                  <span className="absolute top-0 -translate-x-1/2 text-[11px] text-muted" style={{ left: scale.at(scale.median) }}>mediana</span>
                  <div className="absolute top-[18px] h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-paper bg-accent-500" style={{ left: scale.at(ppm2) }} />
                  <span className="absolute top-9 -translate-x-1/2 text-[11px] font-medium" style={{ left: scale.at(ppm2) }}>este</span>
                </div>
                <figcaption className="mt-1 text-xs text-muted">
                  A faixa verde mostra onde está a metade do meio dos comparáveis: de {brl(scale.p25)} a {brl(scale.p75)} por m².
                </figcaption>
              </figure>
            )}

            {range && (
              <p className="mt-5 border-t border-line pt-4 text-sm">
                <span className="text-muted">Faixa estimada para este imóvel, pelo preço por m² da metade do meio dos comparáveis: </span>
                <strong className="font-semibold">{formatBRL(range[0] * 100)} a {formatBRL(range[1] * 100)}{l.purpose === "rent" ? "/mês" : ""}</strong>
              </p>
            )}
            <p className="mt-3 text-xs text-muted">
              Comparáveis: {PROPERTY_TYPE_LABEL[l.property_type].toLowerCase()}s de {bucketLabel(l.bedrooms)} {l.purpose === "rent" ? "para alugar" : "à venda"} ativos em{" "}
              {l.neighborhood_name}, sem contar este. Calculado em {formatDate(ev.computed_at)}.
            </p>
          </section>

          <section aria-labelledby="ia" className="rounded-xl border border-line bg-white p-5">
            <h2 id="ia" className="text-xl font-medium">Análise por IA</h2>
            <div className="mt-3">
              {hasAiAnalysis(plan) ? (
                <AnalysisPanel listingId={l.id} initial={cached} />
              ) : (
                <p className="text-sm text-muted">
                  Disponível nos planos Investidor e Profissional. <Link href="/investidor/assinatura" className="underline">Ver planos</Link>
                </p>
              )}
            </div>
          </section>
        </>
      )}

      {comps.length > 0 && (
        <section aria-labelledby="comparaveis">
          <h2 id="comparaveis" className="text-xl font-medium">Imóveis parecidos no bairro</h2>
          <p className="mt-1 text-sm text-muted">Os {comps.length} com preço por m² mais próximo deste.</p>
          <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr><th className="px-4 py-2 font-medium">Imóvel</th><th className="px-4 py-2 font-medium">Área</th><th className="px-4 py-2 font-medium">Quartos</th><th className="px-4 py-2 font-medium">Preço</th><th className="px-4 py-2 font-medium">R$/m²</th></tr>
              </thead>
              <tbody>
                {comps.map((c) => (
                  <tr key={c.id} className="border-b border-line last:border-0">
                    <td className="max-w-xs truncate px-4 py-2"><Link href={listingUrl(c)} className="hover:underline">{c.title}</Link></td>
                    <td className="px-4 py-2">{formatArea(Number(c.area_m2))}</td>
                    <td className="px-4 py-2">{c.bedrooms}</td>
                    <td className="px-4 py-2">{formatBRL(c.price_cents)}</td>
                    <td className="px-4 py-2">{brl(Number(c.price_per_m2))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="text-xs text-muted">{INVESTOR_DISCLAIMER}</p>
    </article>
  );
}
