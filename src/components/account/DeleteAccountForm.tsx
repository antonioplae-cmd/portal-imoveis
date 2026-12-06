"use client";

import { useActionState } from "react";
import { deleteMyAccount, type DeleteState } from "@/app/(site)/conta/privacidade/actions";
import { FormAlert, inputClass } from "@/components/forms/ui";

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<DeleteState, FormData>(deleteMyAccount, {});
  return (
    <form action={action} className="mt-4 space-y-3" aria-label="Excluir minha conta">
      <FormAlert error={state.error} />
      <label className="block text-sm font-medium">
        Sua senha
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </label>
      <label className="block text-sm font-medium">
        Digite EXCLUIR para confirmar
        <input name="confirm" required autoComplete="off" className={inputClass} />
      </label>
      <button disabled={pending} className="rounded-lg bg-red-800 px-4 py-2.5 font-semibold text-white disabled:opacity-60">
        {pending ? "Excluindo…" : "Excluir minha conta"}
      </button>
    </form>
  );
}
