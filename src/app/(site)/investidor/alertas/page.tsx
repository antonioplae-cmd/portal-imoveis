import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { getCities } from "@/lib/data/listings";
import { getInvestorPlan, myAlerts } from "@/lib/data/investor";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { formatBRLShort } from "@/lib/format";
import { InvestorPaywall } from "@/components/investor/InvestorPaywall";
import { AlertForm } from "@/components/investor/AlertForm";
import { deleteAlert, toggleAlert } from "../actions";
import { SITE } from "@/config/site";

export const metadata: Metadata = { title: "Meus alertas", robots: { index: false } };

const ERRORS: Record<string, string> = {
  ALERT_CITY_LIMIT: "Seu plano não permite alertas ativos em mais cidades. Desative um alerta de outra cidade ou mude de plano.",
  ALERT_NO_PLAN: "Assine um plano de investidor para usar alertas.",
};

export default async function AlertsPage({ searchParams }: PageProps<"/investidor/alertas">) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/investidor/alertas");
  const plan = await getInvestorPlan();
  if (!plan) return <InvestorPaywall feature="Alertas de oportunidades" />;

  const { erro } = await searchParams;
  const [alerts, cities] = await Promise.all([myAlerts(), getCities()]);
  const cityName = Object.fromEntries(cities.map((c) => [c.id, `${c.name} - ${c.uf}`]));
  const defaultCity = (cities.find((c) => c.slug === SITE.defaultCitySlug) ?? cities[0]).id;
  const activeCities = new Set(alerts.filter((a) => a.active).map((a) => a.city_id)).size;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-medium">Meus alertas</h1>
        <p className="mt-1 text-sm text-muted">
          Plano {plan.name}: {plan.alert_frequency === "immediate" ? "aviso por e-mail assim que um imóvel novo entra no critério" : "um e-mail por dia com os imóveis novos"}
          {" · "}
          {plan.max_cities == null ? "cidades ilimitadas" : `${activeCities} de ${plan.max_cities} ${plan.max_cities === 1 ? "cidade" : "cidades"} em uso`}.
        </p>
      </div>

      {typeof erro === "string" && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{ERRORS[erro] ?? "Não foi possível mudar o alerta."}</p>
      )}

      <section aria-labelledby="lista">
        <h2 id="lista" className="text-xl font-medium">Alertas</h2>
        {alerts.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nenhum alerta ainda. Crie o primeiro abaixo.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-white" data-testid="alert-list">
            {alerts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className={a.active ? "" : "opacity-60"}>
                  <p className="font-medium">
                    {cityName[a.city_id]} · {a.purpose === "rent" ? "aluguel" : "venda"} · {a.min_discount_pct.toLocaleString("pt-BR")}% abaixo ou mais
                  </p>
                  <p className="text-sm text-muted">
                    {a.property_types.length ? a.property_types.map((t) => PROPERTY_TYPE_LABEL[t]).join(", ") : "Todos os tipos"}
                    {a.min_price_cents != null && ` · a partir de ${formatBRLShort(a.min_price_cents)}`}
                    {a.max_price_cents != null && ` · até ${formatBRLShort(a.max_price_cents)}`}
                    {!a.active && " · pausado"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <form action={toggleAlert}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="active" value={a.active ? "0" : "1"} />
                    <button className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-surface">{a.active ? "Pausar" : "Retomar"}</button>
                  </form>
                  <form action={deleteAlert}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className="rounded-lg border border-line px-3 py-1.5 text-sm text-red-800 hover:bg-red-50" aria-label="Excluir alerta">Excluir</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="novo" className="rounded-xl border border-line bg-white p-5">
        <h2 id="novo" className="text-xl font-medium">Novo alerta</h2>
        <p className="mt-1 text-sm text-muted">Você recebe os imóveis publicados depois de criar o alerta. Os que já estão no ar aparecem em Oportunidades.</p>
        <div className="mt-4">
          <AlertForm cities={cities.map(({ id, name, uf }) => ({ id, name, uf }))} defaultCity={defaultCity} />
        </div>
      </section>
    </div>
  );
}
