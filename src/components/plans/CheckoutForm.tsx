"use client";

import { useActionState } from "react";
import { startCheckout, type CheckoutState } from "@/app/(site)/assinar/actions";
import { ActionForm } from "@/components/forms/ActionForm";
import { FormAlert, inputClass, primaryButton } from "@/components/forms/ui";

export function CheckoutForm({
  planId,
  defaultName,
  askAgencyName,
  cpfOnly,
  submitLabel,
}: {
  planId: string;
  defaultName: string;
  askAgencyName: boolean;
  cpfOnly: boolean;
  submitLabel: string;
}) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(startCheckout, {});
  const f = state.fields ?? {};
  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="planId" value={planId} />
      <FormAlert error={state.error} />
      {askAgencyName && (
        <label className="block text-sm font-medium">
          Nome da imobiliária
          <input name="agencyName" required maxLength={120} defaultValue={f.agencyName} className={inputClass} />
        </label>
      )}
      <label className="block text-sm font-medium">
        {cpfOnly ? "Nome completo" : "Nome completo ou razão social"}
        <input name="name" required minLength={3} maxLength={120} defaultValue={f.name ?? defaultName} autoComplete="name" className={inputClass} />
      </label>
      <label className="block text-sm font-medium">
        {cpfOnly ? "CPF" : "CPF ou CNPJ"}
        <input name="cpfCnpj" required inputMode="numeric" defaultValue={f.cpfCnpj} className={inputClass} aria-describedby="cpf-ajuda" />
        <span id="cpf-ajuda" className="mt-1 block text-xs font-normal text-muted">
          {cpfOnly ? "O mesmo CPF do cadastro de proprietário." : "Exigido para emitir a cobrança."} Não guardamos o número: só o enviamos ao serviço de pagamento.
        </span>
      </label>
      <button type="submit" disabled={pending} className={`${primaryButton} w-full`}>
        {pending ? "Preparando o pagamento…" : submitLabel}
      </button>
    </ActionForm>
  );
}
