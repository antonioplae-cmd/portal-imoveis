"use client";

import { useState, useTransition } from "react";
import { confirmLead, startLead, type LeadContact as Contact, type LeadInput } from "@/app/(site)/imovel/lead-actions";
import { leadConsent } from "@/lib/domain/consents";
import { formatPhone } from "@/lib/domain/phone";
import { OtpDeliveryHint } from "@/components/forms/OtpDeliveryHint";
import { DevCodeNotice, FormAlert, inputClass } from "@/components/forms/ui";
import { IconPhone } from "@/components/ui/icons";

type Props = { listingId: string; advertiserName: string; advertiserLabel: string; listingTitle: string; source: "listing" | "vitrine" };

export function LeadContact({ listingId, advertiserName, advertiserLabel, listingTitle, source }: Props) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", message: `Olá! Tenho interesse no imóvel "${listingTitle}". Podemos conversar?`, consent: false });
  const [challenge, setChallenge] = useState<{ id: string; phone: string; devCode?: string; channel?: string } | null>(null);
  const [code, setCode] = useState("");
  const [contact, setContact] = useState<Contact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const consent = leadConsent(advertiserName);

  const input = (): LeadInput => ({ listingId, name: form.name, phone: form.phone, message: form.message, consent: form.consent as true, source });

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-full rounded-lg bg-accent-400 px-4 py-3 font-semibold text-ink hover:bg-accent-300">
        Falar com {advertiserLabel}
      </button>
    );
  }

  if (contact) {
    return (
      <div role="status" className="space-y-3 rounded-lg bg-brand-50 p-4 text-sm" data-testid="lead-done">
        <p className="font-semibold text-brand-900">
          {contact.grouped ? "Contato reenviado." : "Contato enviado."} {contact.advertiserName} recebeu seu nome e telefone.
        </p>
        {contact.isSample ? (
          <p className="text-brand-900">Este é um anúncio de exemplo: nenhum contato real foi enviado e não há telefone para mostrar.</p>
        ) : contact.phone ? (
          <>
            <a href={`tel:${contact.phone}`} className="flex items-center gap-2 font-semibold text-ink"><IconPhone size={18} /> {formatPhone(contact.phone)}</a>
            {contact.whatsapp && (
              <a href={contact.whatsapp} target="_blank" rel="noreferrer" className="block rounded-lg bg-[#1f7a4d] px-4 py-2.5 text-center font-semibold text-white hover:opacity-90">
                Conversar no WhatsApp
              </a>
            )}
          </>
        ) : (
          <p>O anunciante vai entrar em contato pelo seu telefone.</p>
        )}
      </div>
    );
  }

  if (challenge) {
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const r = await confirmLead(input(), challenge.id, code);
            if (r.step === "done") setContact(r.contact);
            else if (r.step === "error") setError(r.error);
          });
        }}
      >
        <p className="text-sm">Digite o código de 6 dígitos enviado para <strong>{formatPhone(challenge.phone)}</strong>.</p>
        <DevCodeNotice code={challenge.devCode} />
        <OtpDeliveryHint challengeId={challenge.id} channel={challenge.channel} />
        <FormAlert error={error} />
        <label className="block text-sm font-medium">
          Código
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={inputClass + " font-mono tracking-widest"} autoFocus required />
        </label>
        <button disabled={pending || code.length !== 6} className="w-full rounded-lg bg-accent-400 px-4 py-3 font-semibold text-ink hover:bg-accent-300 disabled:opacity-60">
          {pending ? "Conferindo…" : "Confirmar e enviar"}
        </button>
        <button type="button" onClick={() => { setChallenge(null); setCode(""); setError(null); }} className="w-full text-sm text-brand-700 underline">
          Corrigir telefone
        </button>
      </form>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await startLead(input());
          if (r.step === "code") setChallenge({ id: r.challengeId, phone: r.phone, devCode: r.devCode, channel: r.channel });
          else if (r.step === "done") setContact(r.contact);
          else setError(r.error);
        });
      }}
    >
      <FormAlert error={error} />
      <label className="block text-sm font-medium">
        Seu nome
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" required maxLength={80} className={inputClass} />
      </label>
      <label className="block text-sm font-medium">
        Celular com WhatsApp
        <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" autoComplete="tel" placeholder="(11) 98765-4321" required className={inputClass} />
      </label>
      <label className="block text-sm font-medium">
        Mensagem
        <textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} rows={3} maxLength={1000} className={inputClass} />
      </label>
      <label className="flex items-start gap-2 text-xs text-muted">
        <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} required className="mt-0.5 h-4 w-4 accent-brand-700" />
        <span>{consent.text}</span>
      </label>
      <button disabled={pending} className="w-full rounded-lg bg-accent-400 px-4 py-3 font-semibold text-ink hover:bg-accent-300 disabled:opacity-60">
        {pending ? "Enviando…" : "Receber código e enviar"}
      </button>
      <p className="text-xs text-muted">Confirmamos seu telefone por código para proteger o anunciante de contatos falsos. Ninguém paga por este contato.</p>
    </form>
  );
}
