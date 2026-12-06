import type { Metadata } from "next";
import Link from "next/link";
import { requireAdvertiser } from "@/lib/data/advertiser";
import { createClient } from "@/lib/supabase/server";
import { LEAD_STATUS_LABEL, LeadItem, type LeadRow } from "@/components/advertiser/LeadItem";

export const metadata: Metadata = { title: "Contatos", robots: { index: false } };

export default async function LeadsPage({ searchParams }: PageProps<"/painel/leads">) {
  const adv = await requireAdvertiser();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select("id, buyer_name, buyer_phone_e164, message, status, created_at, duplicate_of, sender_is_broker, disputed_at, dispute_status, listing:listings(id, title)")
    .eq("advertiser_id", adv.user.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (status && status in LEAD_STATUS_LABEL) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw error;
  const leads = (data ?? []) as unknown as LeadRow[];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Contatos</h1>
      <p className="text-sm text-muted">Todos os telefones foram confirmados por código. Você não paga por contato. Responda rápido: quem responde no mesmo dia fecha mais negócios.</p>
      <nav aria-label="Filtrar contatos" className="flex flex-wrap gap-2">
        {[["", "Todos"], ...Object.entries(LEAD_STATUS_LABEL)].map(([k, label]) => (
          <Link key={k} href={k ? `/painel/leads?status=${k}` : "/painel/leads"} aria-current={status === k ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm ${status === k ? "bg-brand-900 font-semibold text-white" : "bg-surface"}`}>
            {label}
          </Link>
        ))}
      </nav>
      {leads.length === 0 ? (
        <p className="rounded-xl bg-surface p-8 text-center text-muted">Nenhum contato {status ? "com este filtro" : "ainda"}.</p>
      ) : (
        <ul className="space-y-3">
          {leads.map((l) => <LeadItem key={l.id} lead={l} advertiserName={adv.displayName} />)}
        </ul>
      )}
    </div>
  );
}
