"use client";

import { useState, useTransition } from "react";
import { disputeLead, updateLeadStatus } from "@/app/(site)/painel/leads/actions";
import { formatPhone, whatsappUrl } from "@/lib/domain/phone";
import { inputClass } from "@/components/forms/ui";

export const LEAD_STATUS_LABEL = {
  new: "Novo",
  contacted: "Respondido",
  visit_scheduled: "Visita marcada",
  lost: "Não avançou",
  closed: "Negócio fechado",
} as const;

export type LeadRow = {
  id: string;
  buyer_name: string;
  buyer_phone_e164: string;
  message: string | null;
  status: keyof typeof LEAD_STATUS_LABEL;
  created_at: string;
  duplicate_of: string | null;
  sender_is_broker: boolean;
  disputed_at: string | null;
  dispute_status: string | null;
  listing: { id: string; title: string } | null;
};

const DISPUTE_REASONS = ["Telefone não existe ou é de outra pessoa", "Contato de outro corretor oferecendo serviço", "Mensagem ofensiva ou spam"];

export function LeadItem({ lead, advertiserName }: { lead: LeadRow; advertiserName: string }) {
  const [pending, start] = useTransition();
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <li className={`rounded-xl border p-4 ${lead.status === "new" ? "border-brand-300 bg-brand-50/40" : "border-line"}`} data-testid="lead-item">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {lead.buyer_name}
            {lead.status === "new" && <span className="ml-2 rounded-full bg-brand-900 px-2 py-0.5 text-xs text-white">novo</span>}
          </p>
          <p className="text-sm">
            <a href={`tel:${lead.buyer_phone_e164}`} className="font-medium underline">{formatPhone(lead.buyer_phone_e164)}</a>
            <span className="ml-1 text-xs text-muted">(confirmado por código)</span>
          </p>
          <p className="text-xs text-muted">
            {new Date(lead.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {lead.listing?.title ?? "Anúncio removido"}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {lead.duplicate_of && <span className="rounded bg-surface px-1.5 text-xs">mesmo contato de antes</span>}
            {lead.sender_is_broker && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-900">telefone de corretor cadastrado</span>}
            {lead.disputed_at && <span className="rounded bg-red-50 px-1.5 text-xs text-red-800">contestado{lead.dispute_status === "accepted" ? " (aceito)" : lead.dispute_status === "rejected" ? " (recusado)" : " (em análise)"}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={whatsappUrl(lead.buyer_phone_e164, `Olá, ${lead.buyer_name.split(" ")[0]}! Aqui é ${advertiserName}, sobre o imóvel "${lead.listing?.title ?? ""}".`)}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-[#1f7a4d] px-3 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            WhatsApp
          </a>
          <label>
            <span className="sr-only">Status do contato</span>
            <select
              defaultValue={lead.status}
              disabled={pending}
              onChange={(e) => start(() => updateLeadStatus(lead.id, e.target.value as LeadRow["status"]))}
              className="h-10 rounded-lg border border-line bg-white px-2 text-sm"
            >
              {Object.entries(LEAD_STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>
      {lead.message && <p className="mt-3 whitespace-pre-line rounded-lg bg-surface p-3 text-sm">{lead.message}</p>}
      {!lead.disputed_at && (
        <div className="mt-2">
          {!disputing ? (
            <button onClick={() => setDisputing(true)} className="text-xs text-muted underline">Contestar este contato</button>
          ) : (
            <form
              className="mt-2 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await disputeLead(lead.id, reason);
                  if (!r.ok) setError(r.error ?? "Não foi possível contestar.");
                  else setDisputing(false);
                });
              }}
            >
              <label className="min-w-64 flex-1 text-sm">
                Motivo
                <input value={reason} onChange={(e) => setReason(e.target.value)} list={`dispute-${lead.id}`} className={inputClass} required />
                <datalist id={`dispute-${lead.id}`}>{DISPUTE_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
              </label>
              <button disabled={pending} className="rounded-lg border border-line px-3 py-2.5 text-sm font-semibold">Enviar</button>
              <button type="button" onClick={() => setDisputing(false)} className="px-2 py-2.5 text-sm text-muted">Cancelar</button>
              {error && <p role="alert" className="w-full text-sm text-red-800">{error}</p>}
            </form>
          )}
        </div>
      )}
    </li>
  );
}
