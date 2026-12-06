import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { favoriteListings } from "@/lib/data/listings";
import { ListingCard } from "@/components/listing/ListingCard";

export const metadata: Metadata = { title: "Favoritos", robots: { index: false } };

export default async function FavoritesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/favoritos");
  const listings = await favoriteListings();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Favoritos</h1>
      {listings.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-line p-10 text-center">
          <p className="font-semibold">Você ainda não salvou nenhum imóvel.</p>
          <p className="mt-1 text-sm text-muted">Toque no coração de um anúncio para guardá-lo aqui.</p>
          <Link href="/busca" className="mt-4 inline-block rounded-lg bg-brand-900 px-5 py-2.5 text-sm font-semibold text-white">Buscar imóveis</Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((l) => (
            <ListingCard key={l.id} listing={l} favorite showBand={false} />
          ))}
        </div>
      )}
    </div>
  );
}
