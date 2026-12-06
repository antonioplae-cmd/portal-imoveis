"use client";

import { useActionState } from "react";
import { requestVisit, type VisitFormState } from "@/app/(site)/conta/visitas/actions";
import { ActionForm } from "@/components/forms/ActionForm";
import { FormAlert, inputClass, primaryButton } from "@/components/forms/ui";

/** min e max vêm do servidor ("2026-12-20T15:30", horário de Brasília) */
export function VisitRequestForm({ listingId, min, max }: { listingId: string; min: string; max: string }) {
  const [state, action, pending] = useActionState<VisitFormState, FormData>(requestVisit.bind(null, listingId), {});
  const f = state.fields ?? {};
  return (
    <ActionForm action={action} className="space-y-4" aria-label="Pedir visita">
      <label className="block text-sm font-medium">
        Dia e horário
        <input type="datetime-local" name="when" min={min} max={max} step={900} defaultValue={f.when} required className={inputClass} />
        <span className="mt-1 block text-xs font-normal text-muted">Entre 7h e 20h (horário de Brasília), com pelo menos 2 horas de antecedência.</span>
      </label>
      <label className="block text-sm font-medium">
        Mensagem para o anunciante <span className="font-normal text-muted">(opcional)</span>
        <textarea name="note" rows={3} maxLength={500} defaultValue={f.note} placeholder="Ex.: vou com meu cônjuge; posso em outro horário se precisar." className={inputClass} />
      </label>
      <FormAlert error={state.error} />
      <button disabled={pending} className={primaryButton}>{pending ? "Enviando…" : "Pedir visita"}</button>
    </ActionForm>
  );
}
