"use client";

import { useActionState, useState } from "react";
import { chooseActiveListings, type ChooseState } from "@/app/(site)/painel/assinatura/actions";
import { ActionForm } from "@/components/forms/ActionForm";
import { FormAlert, primaryButton } from "@/components/forms/ui";

export function ChooseListingsForm({ limit, listings }: { limit: number | null; listings: { id: string; title: string; active: boolean }[] }) {
  const [state, action, pending] = useActionState<ChooseState, FormData>(chooseActiveListings, {});
  const [keep, setKeep] = useState<Set<string>>(
    () => new Set(listings.filter((l) => l.active).slice(0, limit ?? undefined).map((l) => l.id)),
  );
  const full = limit !== null && keep.size >= limit;

  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert error={state.error} />
      <p className="text-sm font-medium" aria-live="polite">
        {keep.size} {limit !== null ? `de ${limit}` : ""} {keep.size === 1 ? "selecionado" : "selecionados"}
      </p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {listings.map((l) => {
          const checked = keep.has(l.id);
          return (
            <li key={l.id}>
              <label className="flex items-center gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  name="keep"
                  value={l.id}
                  checked={checked}
                  disabled={!checked && full}
                  onChange={(e) => {
                    const next = new Set(keep);
                    if (e.target.checked) next.add(l.id);
                    else next.delete(l.id);
                    setKeep(next);
                  }}
                />
                <span className="flex-1">{l.title}</span>
                <span className="text-xs text-muted">{l.active ? "No ar" : "Pausado pelo limite"}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <button type="submit" disabled={pending} className={primaryButton}>{pending ? "Salvando…" : "Salvar escolha"}</button>
    </ActionForm>
  );
}
