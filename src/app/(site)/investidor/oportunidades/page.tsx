import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { favoriteIds, getCities } from "@/lib/data/listings";
import { getInvestorPlan, hasExport, opportunities } from "@/lib/data/investor";
import { DISCOUNT_OPTIONS, opportunityQuery, parseOpportunityParams } from "@/lib/investor/params";
import { TYPE_PARAM } from "@/lib/search/params";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { ListingCard } from "@/components/listing/ListingCard";
import { INVESTOR_DISCLAIMER, InvestorPaywall } from "@/components/investor/InvestorPaywall";

export const metadata: Metadata = { title: "Oportunidades", robots: { index: false } };

const field = "h-11 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default async function OpportunitiesPage({ searchParams }: PageProps<"/investidor/oportunidades">) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/investidor/oportunidades");
  const plan = await getInvestorPlan();
  if (!plan) return <InvestorPaywall feature="Oportunidades" />;

  const cities = await getCities();
  const f = parseOpportunityParams(await searchParams, cities.map((c) => c.slug));
  const city = cities.find((c) => c.slug === f.city)!;
  const [{ items, total }, favs] = await Promise.all([opportunities(f), favoriteIds()]);
  const pages = Math.max(1, Math.ceil(total / 24));
  const typeParam = Object.fromEntries(Object.entries(TYPE_PARAM).map(([k, v]) => [v, k]));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-medium">Oportunidades em {city.name}</h1>
          <p className="mt-1 text-sm text-muted">
            Imóveis com preço por m² pelo menos {f.minDiscount}% abaixo da mediana dos parecidos do bairro. Os de maior desconto aparecem primeiro.
          </p>
        </div>
        {hasExport(plan) && total > 0 && (
          <a href={`/investidor/exportar?${opportunityQuery(f, 1)}`} className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium hover:bg-surface">
            Exportar planilha (CSV)
          </a>
        )}
      </div>

      <form method="get" className="mt-5 grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]" aria-label="Filtrar oportunidades">
        <label className="text-xs font-medium text-muted">
          Cidade
          <select name="cidade" defaultValue={f.city} className={field + " mt-1 text-ink"}>
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>{c.name} - {c.uf}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Finalidade
          <select name="finalidade" defaultValue={f.purpose === "rent" ? "aluguel" : "venda"} className={field + " mt-1 text-ink"}>
            <option value="venda">Venda</option>
            <option value="aluguel">Aluguel</option>
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Tipo
          <select name="tipo" defaultValue={f.types[0] ? typeParam[f.types[0]] : ""} className={field + " mt-1 text-ink"}>
            <option value="">Todos</option>
            {Object.entries(PROPERTY_TYPE_LABEL).map(([type, label]) => (
              <option key={type} value={typeParam[type]}>{label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Desconto mínimo
          <select name="desconto" defaultValue={String(f.minDiscount)} className={field + " mt-1 text-ink"}>
            {[...new Set([...DISCOUNT_OPTIONS, f.minDiscount])].sort((a, b) => a - b).map((d) => (
              <option key={d} value={d}>{d}% abaixo</option>
            ))}
          </select>
        </label>
        <button className="h-11 self-end rounded-lg bg-brand-900 px-5 text-sm font-medium text-paper hover:bg-brand-800">Filtrar</button>
      </form>

      <p className="mt-6 text-sm font-medium">
        {total.toLocaleString("pt-BR")} {total === 1 ? "oportunidade" : "oportunidades"}
      </p>
      {total === 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">
          Nenhum imóvel com esse desconto agora. Tente um desconto menor, outro tipo ou{" "}
          <Link href="/investidor/alertas" className="underline">crie um alerta</Link> para saber quando aparecer.
        </div>
      )}
      <div className="mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((l) => (
          <ListingCard
            key={l.id}
            listing={l}
            favorite={favs.has(l.id)}
            showBand={false}
            footer={
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>
                  <strong className="font-semibold text-brand-800">{Number(l.discount_pct).toLocaleString("pt-BR")}% abaixo</strong>
                  <span className="text-muted"> · {l.price_comparables} comparáveis</span>
                </span>
                <Link href={`/investidor/imovel/${l.id}`} className="font-medium text-brand-700 underline underline-offset-4">Ver análise</Link>
              </div>
            }
          />
        ))}
      </div>

      {pages > 1 && (
        <nav aria-label="Paginação" className="mt-8 flex items-center justify-center gap-2">
          {f.page > 1 && <Link href={`?${opportunityQuery(f, f.page - 1)}`} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-surface">Anterior</Link>}
          <span className="px-3 text-sm text-muted">Página {f.page} de {pages}</span>
          {f.page < pages && <Link href={`?${opportunityQuery(f, f.page + 1)}`} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-surface">Próxima</Link>}
        </nav>
      )}
      <p className="mt-8 text-xs text-muted">{INVESTOR_DISCLAIMER}</p>
    </div>
  );
}
