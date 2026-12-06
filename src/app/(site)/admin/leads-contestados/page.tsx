import { createAdminClient } from "@/lib/supabase/admin";
import { advertiserNames } from "@/lib/data/admin";
import { formatPhone } from "@/lib/domain/phone";
import { inputClass } from "@/components/forms/ui";
import { resolveLeadDispute } from "../moderation-actions";

export const dynamic = "force-dynamic";

type Row = {
  id: string; buyer_name: string; buyer_phone_e164: string; message: string | null; created_at: string; disputed_at: string; dispute_reason: string | null;
  advertiser_id: string; duplicate_of: string | null; sender_is_broker: boolean; listings: { title: string } | null;
};

export default async function DisputesQueue() {
  const db = createAdminClient();
  const { data } = await db
    .from("leads")
    .select("id, buyer_name, buyer_phone_e164, message, created_at, disputed_at, dispute_reason, advertiser_id, duplicate_of, sender_is_broker, listings(title)")
    .eq("dispute_status", "open")
    .order("disputed_at", { ascending: true })
    .limit(200);
  const rows = (data ?? []) as unknown as Row[];
  const names = await advertiserNames(rows.map((r) => r.advertiser_id));
  // Quantos contatos o mesmo telefone mandou em 30 dias (ajuda a ver robô ou concorrente)
  const phones = [...new Set(rows.map((r) => r.buyer_phone_e164))];
  const since = new Date(new Date().getTime() - 30 * 86400_000).toISOString(); // Server Component: uma vez por requisição
  const { data: recent } = phones.length ? await db.from("leads").select("buyer_phone_e164").in("buyer_phone_e164", phones).gte("created_at", since) : { data: [] };
  const perPhone = new Map<string, number>();
  for (const r of recent ?? []) perPhone.set(r.buyer_phone_e164, (perPhone.get(r.buyer_phone_e164) ?? 0) + 1);

  return (
    <div>
      <h1 className="text-2xl font-semibold">Leads contestados</h1>
      <p className="mt-1 text-sm text-muted">
        O anunciante diz que o contato não é real ou não é para ele. Aceitar tira o contato das estatísticas; o telefone foi confirmado por código, então recuse quando não houver sinal de abuso.
      </p>
      {rows.length === 0 && <p className="mt-8 rounded-xl bg-surface p-6 text-center text-muted">Nenhuma contestação aberta.</p>}
      <ul className="mt-6 space-y-4">
        {rows.map((r) => (
          <li key={r.id} className="rounded-xl border border-line p-5 text-sm" data-testid="dispute-item">
            <p className="font-semibold">{r.buyer_name} · {formatPhone(r.buyer_phone_e164)}</p>
            <p className="text-muted">
              Para {names.get(r.advertiser_id) ?? "-"} · {r.listings?.title ?? "-"} · recebido em {new Date(r.created_at).toLocaleDateString("pt-BR")}
            </p>
            <div className="mt-1 flex flex-wrap gap-2 text-xs">
              <span className="rounded bg-surface px-2 py-0.5">{perPhone.get(r.buyer_phone_e164) ?? 1} contato(s) deste telefone em 30 dias</span>
              {r.sender_is_broker && <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-900">telefone de outro corretor</span>}
              {r.duplicate_of && <span className="rounded bg-surface px-2 py-0.5">repetido</span>}
            </div>
            {r.message && <p className="mt-2">Mensagem: &quot;{r.message}&quot;</p>}
            <p className="mt-2 rounded-lg bg-surface p-3"><strong>Motivo do anunciante:</strong> {r.dispute_reason}</p>
            <form action={resolveLeadDispute} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="leadId" value={r.id} />
              <label className="min-w-64 flex-1 font-medium">
                Observação para o anunciante (opcional)
                <input name="note" maxLength={500} className={inputClass} />
              </label>
              <button name="decision" value="accepted" className="rounded-lg bg-brand-900 px-4 py-2.5 font-semibold text-white">Aceitar</button>
              <button name="decision" value="rejected" className="rounded-lg border border-line px-4 py-2.5 font-semibold hover:bg-surface">Recusar</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
