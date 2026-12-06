import type { Metadata } from "next";
import Link from "next/link";
import { getCities, favoriteIds } from "@/lib/data/listings";
import { getFeed } from "@/lib/data/feed";
import { VideoFeed } from "@/components/feed/VideoFeed";
import { Logo } from "@/components/brand/Logo";
import { IconChevronLeft } from "@/components/ui/icons";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: `Vídeos de imóveis | ${SITE.name}`,
  description: "Passeios em vídeo por imóveis à venda e para alugar, direto de corretores verificados.",
};

export default async function FeedPage({ searchParams }: PageProps<"/feed">) {
  const { cidade } = await searchParams;
  const cities = await getCities();
  const city = typeof cidade === "string" ? cities.find((c) => c.slug === cidade) ?? null : null;
  const [items, favs] = await Promise.all([getFeed(city?.id ?? null, 0), favoriteIds()]);

  return (
    <div className="fixed inset-0 z-50 bg-black text-white">
      <header className="absolute inset-x-0 top-0 z-20 flex items-center gap-3 bg-gradient-to-b from-black/70 to-transparent px-4 pb-6 pt-3">
        <Link href="/" aria-label="Voltar ao início" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 hover:bg-white/25">
          <IconChevronLeft size={20} />
        </Link>
        <Logo tone="dark" className="hidden sm:flex" />
        <nav aria-label="Cidade" className="ml-auto flex gap-1 text-sm">
          <Link href="/feed" aria-current={!city ? "page" : undefined} className={`rounded-full px-3 py-1 ${!city ? "bg-white text-black" : "bg-white/15"}`}>Todas</Link>
          {cities.filter((c) => c.launched).map((c) => (
            <Link key={c.id} href={`/feed?cidade=${c.slug}`} aria-current={city?.id === c.id ? "page" : undefined} className={`rounded-full px-3 py-1 ${city?.id === c.id ? "bg-white text-black" : "bg-white/15"}`}>
              {c.name}
            </Link>
          ))}
        </nav>
      </header>
      {items.length === 0 ? (
        <div className="grid h-full place-items-center p-6 text-center">
          <div>
            <h1 className="text-xl font-semibold">Ainda não há vídeos {city ? `em ${city.name}` : "por aqui"}</h1>
            <p className="mt-2 text-white/70">Os corretores dos planos com feed publicam passeios em vídeo pelos imóveis.</p>
            <Link href="/busca" className="mt-4 inline-block rounded-lg bg-white px-4 py-2 font-semibold text-black">Buscar imóveis</Link>
          </div>
        </div>
      ) : (
        <VideoFeed key={city?.id ?? "all"} initial={items} cityId={city?.id ?? null} favorites={[...favs]} />
      )}
    </div>
  );
}
