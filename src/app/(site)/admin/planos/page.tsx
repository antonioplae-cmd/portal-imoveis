import { createAdminClient } from "@/lib/supabase/admin";
import { formatBRL, plural } from "@/lib/format";
import { setPlanActive } from "../moderation-actions";

export const dynamic = "force-dynamic";

const AUDIENCE: Record<string, string> = { broker: "Corretor", owner: "Proprietário", investor: "Investidor" };

export default async function PlansAdmin() {
  const db = createAdminClient();
  const [{ data: plans }, { data: metrics }] = await Promise.all([
    db.from("plans").select("id, name, audience, price_cents, max_active_listings, weekly_boosts, feed_videos, max_seats, max_cities, active").order("sort_order"),
    db.rpc("admin_metrics", { p_days: 1 }),
  ]);
  const subs = new Map(((metrics?.subscriptions_by_plan ?? []) as { plan: string; total: number; mrr_cents: number }[]).map((s) => [s.plan, s]));

  return (
    <div>
      <h1 className="text-2xl font-semibold">Planos</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        Assinaturas em vigor e receita por plano. Tirar um plano da venda esconde-o de /planos para novas assinaturas; quem já assina continua até cancelar.
        Preços e limites ficam no código (src/config) e no banco, mudados por migração, para não alterar cobranças em andamento sem querer.
      </p>
      <div className="mt-6 overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-left text-sm" data-testid="plans-table">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="p-3">Plano</th><th className="p-3">Público</th><th className="p-3">Preço</th><th className="p-3">Limites</th>
              <th className="p-3 text-right">Assinaturas</th><th className="p-3 text-right">Receita/mês</th><th className="p-3">À venda</th>
            </tr>
          </thead>
          <tbody>
            {(plans ?? []).map((p) => {
              const s = subs.get(p.name);
              const limits = [
                p.max_active_listings != null ? plural(p.max_active_listings, "anúncio", "anúncios") : p.audience === "investor" ? null : "anúncios ilimitados",
                p.weekly_boosts ? `${p.weekly_boosts} destaques/semana` : null,
                p.feed_videos ? "feed de vídeos" : null,
                p.max_seats && p.max_seats > 1 ? `${p.max_seats} corretores` : null,
                p.audience === "investor" ? (p.max_cities ? plural(p.max_cities, "cidade", "cidades") : "cidades ilimitadas") : null,
              ].filter(Boolean).join(" · ");
              return (
                <tr key={p.id} className="border-t border-line">
                  <td className="p-3 font-semibold">{p.name}</td>
                  <td className="p-3">{AUDIENCE[p.audience]}</td>
                  <td className="p-3 tabular-nums">{p.price_cents ? formatBRL(p.price_cents) : "Grátis"}</td>
                  <td className="p-3 text-muted">{limits}</td>
                  <td className="p-3 text-right tabular-nums">{s?.total ?? 0}</td>
                  <td className="p-3 text-right tabular-nums">{formatBRL(s?.mrr_cents ?? 0)}</td>
                  <td className="p-3">
                    <form action={setPlanActive} className="flex items-center gap-2">
                      <input type="hidden" name="planId" value={p.id} />
                      <input type="hidden" name="active" value={p.active ? "0" : "1"} />
                      <span className={p.active ? "" : "font-semibold text-amber-900"}>{p.active ? "Sim" : "Não"}</span>
                      <button className="whitespace-nowrap rounded-lg border border-line px-2.5 py-1 text-xs font-semibold hover:bg-surface" aria-label={`${p.active ? "Tirar da venda" : "Voltar a vender"} o plano ${p.name}`}>
                        {p.active ? "Tirar da venda" : "Voltar a vender"}
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
