"use client";

import { useActionState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { reportListing, type ReportState } from "@/app/(site)/imovel/report-actions";
import { REPORT_REASONS } from "@/lib/domain/moderation";
import { FormAlert, inputClass } from "@/components/forms/ui";

export function ReportListing({ listingId }: { listingId: string }) {
  const [state, action, pending] = useActionState<ReportState, FormData>(reportListing.bind(null, listingId), {});
  const pathname = usePathname();

  return (
    <details className="mt-2 px-1 text-xs text-muted">
      <summary className="cursor-pointer underline">Denunciar anúncio</summary>
      {state.ok ? (
        <p role="status" className="mt-2 rounded-lg bg-brand-50 p-3 text-sm text-brand-900">Denúncia enviada. A equipe analisa e, se for o caso, tira o anúncio do ar.</p>
      ) : state.login ? (
        <p className="mt-2 text-sm">
          <Link href={`/entrar?voltar=${encodeURIComponent(pathname)}`} className="font-semibold text-brand-700 underline">Entre na sua conta</Link> para denunciar.
        </p>
      ) : (
        <form action={action} className="mt-2 space-y-2 rounded-lg border border-line bg-white p-3 text-sm text-ink" aria-label="Denunciar anúncio">
          <FormAlert error={state.error} />
          <fieldset className="space-y-1">
            <legend className="font-medium">O que está errado?</legend>
            {Object.entries(REPORT_REASONS).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="reason" value={value} required /> {label}
              </label>
            ))}
          </fieldset>
          <label className="block">
            Detalhes (opcional)
            <textarea name="details" rows={2} maxLength={1000} className={`${inputClass} text-sm`} />
          </label>
          <button disabled={pending} className="rounded-lg border border-red-300 px-3 py-1.5 font-semibold text-red-800 disabled:opacity-60">
            {pending ? "Enviando…" : "Enviar denúncia"}
          </button>
        </form>
      )}
    </details>
  );
}
