import type { Metadata } from "next";
import Link from "next/link";
import { requireAdvertiser } from "@/lib/data/advertiser";
import { TypeStep } from "@/components/listing-form/Steps";

export const metadata: Metadata = { title: "Cadastrar imóvel", robots: { index: false } };

export default async function NewListingPage() {
  const adv = await requireAdvertiser();
  return (
    <div className="max-w-3xl">
      <Link href="/painel/imoveis" className="text-sm text-brand-700 underline">Meus imóveis</Link>
      <h1 className="mt-2 text-2xl font-semibold">Cadastrar imóvel</h1>
      <p className="mt-1 text-muted">São 7 etapas curtas. Tudo fica salvo como rascunho e você pode continuar depois.</p>
      {adv.kind === "owner" && <p className="mt-3 rounded-lg bg-surface p-3 text-sm">Anúncios de proprietário passam por uma revisão rápida antes de entrar no ar.</p>}
      <div className="mt-6"><TypeStep /></div>
    </div>
  );
}
