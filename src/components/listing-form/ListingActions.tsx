"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  boostListing, changeListingStatus, confirmListing, deleteDraft, publishListing, type ActionResult,
} from "@/app/(site)/painel/imoveis/actions";
import { FormAlert, primaryButton } from "@/components/forms/ui";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const run = (fn: () => Promise<ActionResult | void>) =>
    start(async () => {
      setResult(null);
      const r = await fn();
      if (r) setResult(r);
      router.refresh();
    });
  return { pending, result, run };
}

export function PublishButton({ id, disabled, owner }: { id: string; disabled: boolean; owner: boolean }) {
  const { pending, result, run } = useAction();
  return (
    <div className="space-y-3">
      <FormAlert error={result?.error} message={result?.message} />
      {!result?.ok && (
        <button disabled={disabled || pending} onClick={() => run(() => publishListing(id))} className={primaryButton + " w-full sm:w-auto"}>
          {pending ? "Publicando…" : owner ? "Enviar para revisão" : "Publicar anúncio"}
        </button>
      )}
      {result?.ok && <Link href="/painel/imoveis" className="inline-block font-semibold text-brand-700 underline">Voltar para meus imóveis</Link>}
    </div>
  );
}

type RowProps = {
  id: string;
  status: string;
  pausedReason: string | null;
  purpose: "sale" | "rent";
  boosted: boolean;
  canBoost: boolean;
  expiresInDays: number | null;
};

export function ListingRowActions({ id, status, pausedReason, purpose, boosted, canBoost, expiresInDays }: RowProps) {
  const { pending, result, run } = useAction();
  const btn = "rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:bg-surface disabled:opacity-50";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Link href={`/painel/imoveis/${id}/editar/${status === "draft" ? "revisar" : "texto"}`} className={btn}>
          {status === "draft" ? "Continuar" : "Editar"}
        </Link>
        {status === "active" && (
          <>
            {expiresInDays !== null && expiresInDays <= 7 && (
              <button disabled={pending} onClick={() => run(() => confirmListing(id))} className={btn + " border-accent-400 bg-accent-50"}>
                Ainda está disponível
              </button>
            )}
            {canBoost && !boosted && (
              <button disabled={pending} onClick={() => run(() => boostListing(id))} className={btn + " border-brand-300 text-brand-900"}>
                Destacar por 7 dias
              </button>
            )}
            <button disabled={pending} onClick={() => run(() => changeListingStatus(id, "paused"))} className={btn}>Pausar</button>
            <button
              disabled={pending}
              onClick={() => confirm(purpose === "sale" ? "Marcar como vendido? O anúncio sai do ar." : "Marcar como alugado? O anúncio sai do ar.") && run(() => changeListingStatus(id, purpose === "sale" ? "sold" : "rented"))}
              className={btn}
            >
              {purpose === "sale" ? "Vendido" : "Alugado"}
            </button>
          </>
        )}
        {status === "paused" && pausedReason === "expired" && (
          <button disabled={pending} onClick={() => run(() => confirmListing(id))} className={btn + " border-accent-400 bg-accent-50"}>Ainda está disponível</button>
        )}
        {status === "paused" && pausedReason !== "expired" && pausedReason !== "moderation" && (
          <button disabled={pending} onClick={() => run(() => publishListing(id))} className={btn}>Reativar</button>
        )}
        {status === "draft" && (
          <button disabled={pending} onClick={() => confirm("Excluir este rascunho e as fotos?") && run(() => deleteDraft(id))} className={btn + " text-red-800"}>
            Excluir
          </button>
        )}
      </div>
      <div aria-live="polite">
        {result && <FormAlert error={result.error} message={result.message} />}
      </div>
    </div>
  );
}
