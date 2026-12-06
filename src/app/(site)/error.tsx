"use client";

import Link from "next/link";

/** Falha inesperada numa página: mantém cabeçalho e rodapé e oferece tentar de novo */
export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center" role="alert">
      <h1 className="text-2xl font-semibold">Algo deu errado</h1>
      <p className="mt-2 text-muted">Não conseguimos carregar esta página agora. Tente de novo em alguns segundos.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => retry()} className="rounded-lg bg-brand-900 px-5 py-3 font-semibold text-white hover:bg-brand-800">Tentar de novo</button>
        <Link href="/" className="rounded-lg border border-line px-5 py-3 font-semibold hover:bg-surface">Ir para o início</Link>
      </div>
      {digest && <p className="mt-6 text-xs text-muted">Código para o suporte: {digest}</p>}
    </div>
  );
}
