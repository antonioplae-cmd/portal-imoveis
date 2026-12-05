"use client";

import { useActionState } from "react";
import { inviteBroker, type TeamState } from "@/app/(site)/painel/equipe/actions";
import { ActionForm } from "@/components/forms/ActionForm";
import { FormAlert, inputClass, primaryButton } from "@/components/forms/ui";

export function InviteForm({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState<TeamState, FormData>(inviteBroker, {});
  return (
    <ActionForm action={action} className="space-y-3">
      <FormAlert error={state.error} message={state.message} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="block flex-1 text-sm font-medium">
          E-mail do corretor
          <input name="email" type="email" required disabled={disabled} className={inputClass} />
        </label>
        <button type="submit" disabled={pending || disabled} className={primaryButton}>{pending ? "Enviando…" : "Convidar"}</button>
      </div>
    </ActionForm>
  );
}
