"use client";

import { useActionState } from "react";
import { generateAnalysis, type AnalysisState } from "@/app/(site)/investidor/actions";
import type { PriceAnalysis } from "@/lib/ai/price-analysis";

export function AnalysisPanel({ listingId, initial }: { listingId: string; initial: PriceAnalysis | null }) {
  const [state, action, pending] = useActionState<AnalysisState, FormData>(generateAnalysis, initial ? { analysis: initial } : {});
  const a = state.analysis;

  if (!a) {
    return (
      <form action={action}>
        <input type="hidden" name="listing_id" value={listingId} />
        <p className="text-sm text-muted">
          A IA explica os números acima, levanta motivos possíveis para a diferença de preço e sugere perguntas para fazer ao anunciante.
        </p>
        <button disabled={pending} className="mt-3 rounded-lg bg-brand-900 px-4 py-2.5 text-sm font-medium text-paper hover:bg-brand-800 disabled:opacity-70 print:hidden">
          {pending ? "Analisando…" : "Gerar análise por IA"}
        </button>
        {state.error && <p role="alert" className="mt-2 text-sm text-red-800">{state.error}</p>}
      </form>
    );
  }

  return (
    <div className="space-y-4 text-sm leading-relaxed" data-testid="ai-analysis">
      <p>{a.summary}</p>
      <div>
        <h3 className="font-medium">Motivos possíveis para a diferença</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">{a.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      </div>
      <div>
        <h3 className="font-medium">Perguntas para o anunciante</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">{a.questions.map((q) => <li key={q}>{q}</li>)}</ul>
      </div>
      <p className="text-xs text-muted">{a.source === "ai" ? "Texto gerado por IA a partir dos números desta página." : "Texto montado a partir dos números desta página."}</p>
    </div>
  );
}
