"use client";

import { useState } from "react";
import { IconSearch } from "@/components/ui/icons";

export const AI_EXAMPLE = "Apê de 3 quartos em Pinheiros ou Perdizes, até 1 milhão, com varanda, perto do metrô e que aceite pet";

/**
 * Busca com IA: um formulário comum (POST para /busca/ia), funciona sem JavaScript.
 * Enter envia; Shift+Enter quebra a linha.
 */
export function AiSearchForm({
  city,
  defaultValue = "",
  compact = false,
  autoFocus = false,
}: {
  city: string;
  defaultValue?: string;
  compact?: boolean;
  autoFocus?: boolean;
}) {
  const [pending, setPending] = useState(false);

  return (
    <form action="/busca/ia" method="post" onSubmit={() => setPending(true)} aria-label="Busca com IA" role="search">
      <input type="hidden" name="cidade" value={city} />
      <label className="block">
        <span className={compact ? "sr-only" : "text-sm font-medium text-ink"}>Descreva o imóvel que você procura</span>
        <textarea
          name="pedido"
          defaultValue={defaultValue}
          required
          minLength={3}
          maxLength={300}
          rows={compact ? 2 : 3}
          autoFocus={autoFocus}
          placeholder={`Ex.: ${AI_EXAMPLE}`}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          className={`${compact ? "" : "mt-1.5"} block w-full resize-none rounded-lg border border-line bg-white px-3 py-2.5 text-base leading-snug placeholder:text-muted/80`}
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-52 flex-1 text-xs text-muted">A IA transforma o seu pedido em filtros. Você confere e ajusta tudo na próxima tela.</p>
        <button
          disabled={pending}
          className="flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-900 px-5 font-medium text-paper hover:bg-brand-800 disabled:opacity-70 max-sm:w-full"
        >
          <IconSearch size={18} /> {pending ? "Entendendo o pedido…" : "Buscar com IA"}
        </button>
      </div>
    </form>
  );
}
