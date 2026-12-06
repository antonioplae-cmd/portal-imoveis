"use client";

import { useActionState, useState } from "react";
import { submitReview, type ReviewState } from "@/app/(site)/conta/visitas/actions";
import { ActionForm } from "@/components/forms/ActionForm";
import { FormAlert, inputClass, secondaryButton } from "@/components/forms/ui";

const LABELS = ["", "Muito ruim", "Ruim", "Regular", "Bom", "Excelente"];

export function ReviewForm({ brokerId, brokerName, current }: { brokerId: string; brokerName: string; current?: { rating: number; comment: string | null } }) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(submitReview.bind(null, brokerId), {});
  const [rating, setRating] = useState(current?.rating ?? 0);
  return (
    <ActionForm action={action} className="space-y-3" aria-label={`Avaliar ${brokerName}`}>
      <fieldset>
        <legend className="text-sm font-medium">Como foi o atendimento de {brokerName}?</legend>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer" title={LABELS[n]}>
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="peer sr-only" aria-label={`${n} de 5: ${LABELS[n]}`} />
              <span aria-hidden className={`block px-0.5 text-2xl leading-none peer-focus-visible:outline-2 peer-focus-visible:outline-accent-400 ${n <= rating ? "text-accent-600" : "text-line"}`}>★</span>
            </label>
          ))}
          <span className="ml-2 text-sm text-muted">{LABELS[rating]}</span>
        </div>
      </fieldset>
      <label className="block text-sm font-medium">
        Comentário <span className="font-normal text-muted">(opcional, público)</span>
        <textarea name="comment" rows={3} maxLength={1000} defaultValue={current?.comment ?? ""} placeholder="Pontualidade, clareza nas informações, cordialidade…" className={inputClass} />
      </label>
      <FormAlert error={state.error} message={state.message} />
      <button disabled={pending || !rating} className={secondaryButton}>{pending ? "Salvando…" : current ? "Atualizar avaliação" : "Publicar avaliação"}</button>
    </ActionForm>
  );
}
