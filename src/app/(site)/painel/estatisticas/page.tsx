import type { Metadata } from "next";
import Link from "next/link";
import { requireAdvertiser } from "@/lib/data/advertiser";
import { createClient } from "@/lib/supabase/server";
import { DailyBarChart } from "@/components/stats/DailyBarChart";
import { LISTING_STATUS_LABEL } from "@/components/listing-form/status";
import type { ListingStatus } from "@/lib/domain/types";

export const metadata: Metadata = { title: "Estatísticas", robots: { index: false } };

type Stats = {
  listings: { id: string; title: string; status: ListingStatus; neighborhood_name: string | null; views: number; contact_clicks: number; phone_reveals: number; shares: number; favorites: number; leads: number }[];
  daily: { day: string; views: number; leads: number }[];
};

const PERIODS = [7, 30, 90];

export default async function StatsPage({ searchParams }: PageProps<"/painel/estatisticas">) {
  await requireAdvertiser();
  const { dias } = await searchParams;
  const days = PERIODS.includes(Number(dias)) ? Number(dias) : 30;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_listing_stats", { p_days: days });
  if (error) throw error;
  const stats = data as Stats;
  const sum = (k: keyof Stats["listings"][number]) => stats.listings.reduce((s, l) => s + Number(l[k] ?? 0), 0);
  const views = sum("views");
  const leads = sum("leads");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Estatísticas</h1>
        <nav aria-label="Período" className="flex gap-1 rounded-lg bg-surface p-1">
          {PERIODS.map((p) => (
            <Link key={p} href={`/painel/estatisticas?dias=${p}`} aria-current={p === days ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${p === days ? "bg-white shadow" : "text-muted"}`}>
              {p} dias
            </Link>
          ))}
        </nav>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Visualizações" value={views} />
        <Stat label="Contatos verificados" value={leads} />
        <Stat label="Taxa de contato" text={views ? `${((leads / views) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "-"} />
        <Stat label="Telefones exibidos" value={sum("phone_reveals")} />
        <Stat label="Favoritos (total)" value={sum("favorites")} />
      </dl>

      <div className="grid gap-4 xl:grid-cols-2">
        <DailyBarChart title="Visualizações por dia" unit={["visualização", "visualizações"]} data={stats.daily.map((d) => ({ day: d.day, value: d.views }))} />
        <DailyBarChart title="Contatos verificados por dia" unit={["contato", "contatos"]} data={stats.daily.map((d) => ({ day: d.day, value: d.leads }))} />
      </div>

      <section>
        <h2 className="text-lg font-semibold">Por imóvel</h2>
        {stats.listings.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Os números aparecem quando você tiver anúncios publicados.</p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-surface text-left text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Imóvel</th>
                  <th className="px-3 py-2 text-right font-medium">Visualizações</th>
                  <th className="px-3 py-2 text-right font-medium">Contatos</th>
                  <th className="px-3 py-2 text-right font-medium">Telefone exibido</th>
                  <th className="px-3 py-2 text-right font-medium">Compartilhado</th>
                  <th className="px-3 py-2 text-right font-medium">Favoritos</th>
                </tr>
              </thead>
              <tbody>
                {stats.listings.map((l) => (
                  <tr key={l.id} className="border-t border-line">
                    <td className="max-w-xs px-3 py-2">
                      <span className="block truncate font-medium">{l.title}</span>
                      <span className="text-xs text-muted">{l.neighborhood_name} · {LISTING_STATUS_LABEL[l.status]}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.views.toLocaleString("pt-BR")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.leads.toLocaleString("pt-BR")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.phone_reveals.toLocaleString("pt-BR")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.shares.toLocaleString("pt-BR")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.favorites.toLocaleString("pt-BR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-muted">
          Visualizações contam uma vez a cada 30 minutos por visitante. Contatos repetidos do mesmo telefone em 30 dias contam uma vez; contatos com contestação aceita não contam.
        </p>
      </section>
    </div>
  );
}

function Stat({ label, value, text }: { label: string; value?: number; text?: string }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums">{text ?? (value ?? 0).toLocaleString("pt-BR")}</dd>
    </div>
  );
}
