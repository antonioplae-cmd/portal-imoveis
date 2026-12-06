"use client";

import { useState, useTransition } from "react";
import { revealBrokerContact } from "@/app/(site)/imovel/broker-contact-actions";
import type { BrokerContact, BrokerContactTeaser } from "@/lib/data/broker-contact";
import { IconPhone, IconPin } from "@/components/ui/icons";

type Props = { brokerId: string; listingId?: string | null; teaser: BrokerContactTeaser; compact?: boolean };

/**
 * Contato público do corretor. Telefone, WhatsApp e e-mail aparecem depois do clique
 * (o servidor limita por IP e conta a abertura nas estatísticas do anúncio).
 */
export function BrokerContactCard({ brokerId, listingId = null, teaser, compact = false }: Props) {
  const [contact, setContact] = useState<BrokerContact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function reveal() {
    setError(null);
    start(async () => {
      const res = await revealBrokerContact(brokerId, listingId);
      if (res.ok) setContact(res.contact);
      else setError(res.error);
    });
  }

  const link = "font-semibold text-brand-800 underline-offset-2 hover:underline";

  return (
    <div className={`rounded-lg border border-line text-sm ${compact ? "p-3" : "p-4"}`} data-testid="broker-contact">
      {!contact ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <IconPhone size={16} className="text-muted" />
            <span className="tabular-nums">{teaser.phoneMasked ?? "Telefone do corretor"}</span>
          </span>
          <button type="button" onClick={reveal} disabled={pending} className="rounded-lg border border-brand-900 px-3 py-1.5 font-semibold text-brand-900 hover:bg-brand-50 disabled:opacity-60">
            {pending ? "Abrindo…" : "Ver telefone"}
          </button>
        </div>
      ) : (
        <dl className="space-y-2" aria-live="polite">
          {contact.phoneDisplay && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="sr-only">Celular</dt>
              <dd><a href={`tel:${contact.phone}`} className={`${link} tabular-nums`} data-testid="broker-phone">{contact.phoneDisplay}</a></dd>
              {contact.whatsapp && (
                <dd>
                  <a href={contact.whatsapp} target="_blank" rel="noreferrer" className="rounded-lg bg-brand-900 px-3 py-1.5 font-semibold text-white hover:bg-brand-800">
                    WhatsApp
                  </a>
                </dd>
              )}
            </div>
          )}
          {contact.officePhoneDisplay && (
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Escritório</dt>
              <dd><a href={`tel:${contact.officePhone}`} className={`${link} tabular-nums`}>{contact.officePhoneDisplay}</a></dd>
            </div>
          )}
          {contact.email && (
            <div className="flex justify-between gap-2">
              <dt className="text-muted">E-mail</dt>
              <dd className="min-w-0 truncate"><a href={`mailto:${contact.email}`} className={link}>{contact.email}</a></dd>
            </div>
          )}
          {!contact.phoneDisplay && !contact.officePhoneDisplay && !contact.email && <p className="text-muted">O corretor ainda não informou um telefone público. Use o botão de mensagem.</p>}
        </dl>
      )}
      {teaser.officeAddress && (
        <p className="mt-2 flex items-start gap-2 text-muted">
          <IconPin size={16} className="mt-0.5 shrink-0" /> {teaser.officeAddress}
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
    </div>
  );
}
