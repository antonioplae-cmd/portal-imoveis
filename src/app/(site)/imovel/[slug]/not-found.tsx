import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold">Este imóvel não está mais disponível</h1>
      <p className="mt-2 text-muted">Ele pode ter sido vendido, alugado ou pausado pelo anunciante.</p>
      <Link href="/busca" className="mt-6 inline-block rounded-lg bg-brand-900 px-5 py-3 font-semibold text-white">Buscar outros imóveis</Link>
    </div>
  );
}
