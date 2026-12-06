import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export const metadata: Metadata = { title: "Página não encontrada", robots: { index: false } };

/** Endereço que não existe. Fica fora do grupo (site), por isso monta o cabeçalho e o rodapé aqui. */
export default function NotFound() {
  return (
    <>
      <Header />
      <main id="conteudo" className="flex-1">
        <div className="mx-auto max-w-lg px-4 py-20 text-center">
          <p className="text-sm font-semibold text-brand-700">Erro 404</p>
          <h1 className="mt-2 text-2xl font-semibold">Página não encontrada</h1>
          <p className="mt-2 text-muted">O endereço pode estar errado ou a página foi removida.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/busca" className="rounded-lg bg-brand-900 px-5 py-3 font-semibold text-white hover:bg-brand-800">Buscar imóveis</Link>
            <Link href="/" className="rounded-lg border border-line px-5 py-3 font-semibold hover:bg-surface">Ir para o início</Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
