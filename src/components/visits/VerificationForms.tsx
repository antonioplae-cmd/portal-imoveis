"use client";

import { useActionState } from "react";
import { submitBackgroundCheck, submitIdentity, type VerifyState } from "@/app/(site)/conta/verificacao/actions";
import { ActionForm } from "@/components/forms/ActionForm";
import { FormAlert, inputClass, primaryButton } from "@/components/forms/ui";
import { FileUpload } from "@/components/advertiser/FileUpload";
import { BACKGROUND_CONSENT, VISITOR_IDENTITY_CONSENT } from "@/lib/domain/consents";

export function IdentityForm({ userId, back, defaultName, phoneVerified }: { userId: string; back?: string; defaultName?: string; phoneVerified: boolean }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(submitIdentity, {});
  const f = state.fields ?? {};
  return (
    <ActionForm action={action} className="space-y-4" aria-label="Confirmar identidade">
      {back && <input type="hidden" name="voltar" value={back} />}
      <label className="block text-sm font-medium">
        Nome completo
        <input name="fullName" defaultValue={f.fullName ?? defaultName} autoComplete="name" required className={inputClass} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          CPF
          <input name="cpf" defaultValue={f.cpf} inputMode="numeric" placeholder="000.000.000-00" required className={inputClass} />
        </label>
        <label className="block text-sm font-medium">
          Data de nascimento
          <input name="birthDate" type="date" defaultValue={f.birthDate} required className={inputClass} />
        </label>
      </div>
      <FileUpload name="documentPath" kind="visitante-documento" userId={userId} label="Foto do documento com foto (RG ou CNH, frente)" help="JPG, PNG ou PDF, até 10 MB. Precisa estar legível." />
      <FileUpload name="selfiePath" kind="visitante-selfie" userId={userId} accept="image/jpeg,image/png,image/webp" label="Selfie segurando o documento" help="Seu rosto e o documento precisam aparecer com nitidez." />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" required className="mt-1" />
        <span>{VISITOR_IDENTITY_CONSENT.text}</span>
      </label>
      <FormAlert error={state.error} />
      <button disabled={pending || !phoneVerified} className={primaryButton}>{pending ? "Conferindo…" : "Enviar para conferência"}</button>
      {!phoneVerified && <p className="text-sm text-muted">Confirme o celular acima para enviar.</p>}
    </ActionForm>
  );
}

export function BackgroundForm({ back }: { back?: string }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(submitBackgroundCheck, {});
  const f = state.fields ?? {};
  return (
    <ActionForm action={action} className="space-y-4" aria-label="Conferir antecedentes">
      {back && <input type="hidden" name="voltar" value={back} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Confirme seu CPF
          <input name="cpf" inputMode="numeric" placeholder="000.000.000-00" required className={inputClass} />
        </label>
        <label className="block text-sm font-medium">
          Nome completo da mãe
          <input name="motherName" defaultValue={f.motherName} required className={inputClass} />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" required className="mt-1" />
        <span>{BACKGROUND_CONSENT.text}</span>
      </label>
      <FormAlert error={state.error} />
      <button disabled={pending} className={primaryButton}>{pending ? "Consultando…" : "Fazer a conferência"}</button>
    </ActionForm>
  );
}
