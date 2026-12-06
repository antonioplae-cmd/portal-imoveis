import type { ReactNode } from "react";
import { LEGAL } from "@/config/legal";

/** Moldura das páginas de Termos e Privacidade, com o aviso de rascunho enquanto não houver revisão jurídica */
export function LegalDoc({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="legal mx-auto max-w-3xl px-4 py-12 leading-relaxed">
      {LEGAL.isDraft && (
        <div role="note" className="mb-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" data-testid="legal-draft">
          <strong>Rascunho para revisão jurídica.</strong> Este texto ainda não foi revisado por advogado e os campos entre colchetes
          precisam ser preenchidos antes do lançamento.
        </div>
      )}
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">
        Versão {LEGAL.version} · atualizada em {LEGAL.updatedAt}
      </p>
      <div className="mt-8 space-y-4 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-6 [&_h3]:font-semibold [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:w-full [&_table]:text-sm [&_td]:border-t [&_td]:border-line [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top [&_th]:pb-2 [&_th]:pr-3 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-6">
        {children}
      </div>
    </article>
  );
}
