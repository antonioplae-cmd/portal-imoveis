"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { confirmPhoneCode, sendPhoneCode } from "@/app/(site)/painel/cadastro/actions";
import { formatPhone } from "@/lib/domain/phone";
import { OtpDeliveryHint } from "@/components/forms/OtpDeliveryHint";
import { DevCodeNotice, FormAlert, inputClass, secondaryButton } from "@/components/forms/ui";
import { IconCheck } from "@/components/ui/icons";

const ADVERTISER_HELP = "Os interessados recebem este número depois de confirmarem o próprio telefone.";

export function PhoneVerify({ verifiedPhone, help = ADVERTISER_HELP }: { verifiedPhone: string | null; help?: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!verifiedPhone);
  const [phone, setPhone] = useState("");
  const [challenge, setChallenge] = useState<{ id: string; phone: string; devCode?: string; channel?: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!editing && verifiedPhone) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-brand-50 px-3 py-2.5 text-sm">
        <IconCheck size={18} className="text-brand-700" />
        <span>Celular confirmado: <strong>{formatPhone(verifiedPhone)}</strong></span>
        <button type="button" onClick={() => setEditing(true)} className="ml-auto text-sm font-semibold text-brand-700 underline">Trocar</button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-line p-4">
      <p className="text-sm font-medium">Celular (com WhatsApp)</p>
      <p className="-mt-2 text-xs text-muted">{help}</p>
      <FormAlert error={error} />
      {!challenge ? (
        <div className="flex gap-2">
          <label className="flex-1">
            <span className="sr-only">Celular</span>
            <input className={inputClass + " mt-0"} inputMode="tel" autoComplete="tel" placeholder="(11) 98765-4321" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <button
            type="button"
            disabled={pending || phone.replace(/\D/g, "").length < 10}
            className={secondaryButton}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await sendPhoneCode(phone);
                if (r.ok) setChallenge({ id: r.challengeId, phone: r.phone, devCode: r.devCode, channel: r.channel });
                else setError(r.error);
              })
            }
          >
            {pending ? "Enviando…" : "Enviar código"}
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm">Enviamos um código de 6 dígitos para <strong>{formatPhone(challenge.phone)}</strong>.</p>
          <DevCodeNotice code={challenge.devCode} />
        <OtpDeliveryHint challengeId={challenge.id} channel={challenge.channel} />
          <div className="flex gap-2">
            <label className="flex-1">
              <span className="sr-only">Código</span>
              <input className={inputClass + " mt-0 font-mono tracking-widest"} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </label>
            <button
              type="button"
              disabled={pending || code.length !== 6}
              className={secondaryButton}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await confirmPhoneCode(challenge.id, challenge.phone, code);
                  if (r.ok) {
                    setEditing(false);
                    setChallenge(null);
                    router.refresh();
                  } else setError(r.error ?? "Código incorreto.");
                })
              }
            >
              {pending ? "Conferindo…" : "Confirmar"}
            </button>
          </div>
          <button type="button" className="text-sm text-brand-700 underline" onClick={() => { setChallenge(null); setCode(""); }}>
            Usar outro número
          </button>
        </>
      )}
    </div>
  );
}
