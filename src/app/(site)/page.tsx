import Link from "next/link";
import { SITE } from "@/config/site";
import { activeCount, favoriteIds, featuredListings, getCities, getNeighborhoods, recentListings } from "@/lib/data/listings";
import { HeroSearch } from "@/components/search/HeroSearch";
import { ListingCard } from "@/components/listing/ListingCard";
import { FounderCounter } from "@/components/plans/FounderCounter";
import { RULES } from "@/config/rules";
import { IconCheck, IconPhone, IconShare, IconShield } from "@/components/ui/icons";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const { cidade } = await searchParams;
  const cities = await getCities();
  const city = cities.find((c) => c.slug === cidade) ?? cities.find((c) => c.slug === SITE.defaultCitySlug) ?? cities[0];

  const [featured, recent, total, favs, hoodLists] = await Promise.all([
    featuredListings(city.slug, 6),
    recentListings(city.slug, 6),
    activeCount(city.slug),
    favoriteIds(),
    Promise.all(cities.map(async (c) => [c.slug, await getNeighborhoods(c.slug)] as const)),
  ]);
  const neighborhoodsByCity = Object.fromEntries(hoodLists.map(([slug, list]) => [slug, list.map(({ slug, name }) => ({ slug, name }))]));

  return (
    <>
      <section className="relative overflow-hidden bg-brand-900">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(251,159,36,0.25),transparent_45%),radial-gradient(circle_at_10%_90%,rgba(74,156,150,0.35),transparent_40%)]" />
        <div className="relative mx-auto max-w-5xl px-4 pb-14 pt-12 sm:pt-20">
          <h1 className="max-w-2xl text-3xl font-bold leading-tight text-white sm:text-5xl">
            Encontre o seu próximo imóvel em {city.name}
          </h1>
          <p className="mt-3 max-w-xl text-lg text-brand-100">
            Corretores verificados, contato confirmado por telefone e preço comparado com o bairro.
          </p>
          <div className="mt-8">
            <HeroSearch
              cities={cities.map(({ slug, name, uf }) => ({ slug, name, uf }))}
              neighborhoodsByCity={neighborhoodsByCity}
              initialCity={city.slug}
            />
          </div>
          <p className="mt-4 text-sm text-brand-100">
            {total.toLocaleString("pt-BR")} {total === 1 ? "imóvel ativo" : "imóveis ativos"} em {city.name} agora.
          </p>
        </div>
      </section>

      {featured.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-12" aria-labelledby="destaques">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="destaques" className="text-2xl font-bold">Em destaque em {city.name}</h2>
              <p className="text-sm text-muted">
                Anúncios destacados por corretores assinantes.{" "}
                <Link href="/como-ordenamos" className="underline">Como funciona</Link>
              </p>
            </div>
            <Link href={`/busca?cidade=${city.slug}`} className="text-sm font-semibold text-brand-700 underline">Ver todos</Link>
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((l, i) => (
              <ListingCard key={l.id} listing={l} favorite={favs.has(l.id)} priority={i < 3} />
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-4 pt-12" aria-labelledby="recentes">
        <h2 id="recentes" className="text-2xl font-bold">Anunciados recentemente</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {recent.map((l) => (
            <ListingCard key={l.id} listing={l} favorite={favs.has(l.id)} showBand={false} />
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-16" aria-labelledby="diferenciais">
        <h2 id="diferenciais" className="text-2xl font-bold">Feito para quem compra e para quem anuncia</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: IconShield, title: "Corretor verificado", text: "Conferimos o CRECI de cada corretor antes de os anúncios irem ao ar." },
            { icon: IconPhone, title: "Contato confirmado", text: "Quem pede contato confirma o telefone por código. Menos lead falso para o corretor." },
            { icon: IconCheck, title: "Anúncio sempre atual", text: "Sem confirmação de disponibilidade a cada 30 dias, o anúncio sai do ar sozinho." },
            { icon: IconShare, title: "Vitrine sem concorrentes", text: "O link que o corretor envia ao cliente mostra só os imóveis dele." },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border border-line p-5">
              <Icon size={28} className="text-brand-600" />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-16">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl bg-brand-900 p-8 text-white">
            <p className="text-sm font-semibold uppercase tracking-wide text-accent-300">Para corretores e imobiliárias</p>
            <h2 className="mt-2 text-2xl font-bold">Anuncie sem pagar por lead</h2>
            <p className="mt-2 text-brand-100">
              Assinatura mensal com preço fixo, plano gratuito para começar e leads com telefone confirmado.
              Programa Fundador: os {RULES.founderSlots} primeiros corretores verificados ganham o plano Destaque por {RULES.founderMonths} meses.
            </p>
            <div className="mt-5"><FounderCounter tone="dark" /></div>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link href="/cadastrar?perfil=corretor" className="inline-block rounded-lg bg-accent-400 px-5 py-3 font-bold text-ink hover:bg-accent-300">
                Começar grátis
              </Link>
              <Link href="/planos" className="font-semibold text-white underline">Ver planos</Link>
            </div>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-8">
            <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">Para proprietários</p>
            <h2 className="mt-2 text-2xl font-bold">Venda ou alugue o seu imóvel direto</h2>
            <p className="mt-2 text-muted">Um anúncio ativo por uma assinatura mensal acessível, com selo &quot;Direto com o proprietário&quot;.</p>
            <Link href="/cadastrar?perfil=proprietario" className="mt-6 inline-block rounded-lg bg-brand-900 px-5 py-3 font-bold text-white hover:bg-brand-800">
              Anunciar meu imóvel
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
