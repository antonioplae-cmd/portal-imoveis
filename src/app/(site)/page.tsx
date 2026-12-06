import Link from "next/link";
import { SITE } from "@/config/site";
import { activeCount, favoriteIds, featuredListings, getCities, getNeighborhoods, recentListings } from "@/lib/data/listings";
import { HeroSearch } from "@/components/search/HeroSearch";
import { ListingCard } from "@/components/listing/ListingCard";
import { FounderCounter } from "@/components/plans/FounderCounter";
import { RULES } from "@/config/rules";
import { BlocksIllustration } from "@/components/brand/BlocksIllustration";
import { IconCheck, IconPhone, IconShare, IconShield } from "@/components/ui/icons";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const { cidade, conta } = await searchParams;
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
      {conta === "excluida" && (
        <p role="status" className="bg-brand-50 px-4 py-3 text-center text-sm text-brand-900">
          Sua conta e seus dados pessoais foram excluídos. Enviamos a confirmação por e-mail.
        </p>
      )}
      <section className="border-b border-line">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 pt-10 sm:pt-16 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
          <div>
            <p className="text-sm font-medium text-brand-700">
              {total.toLocaleString("pt-BR")} {total === 1 ? "imóvel ativo" : "imóveis ativos"} em {city.name} agora
            </p>
            <h1 className="mt-3 max-w-xl text-[2.5rem] font-medium leading-[1.05] text-brand-950 sm:text-6xl">
              Seu próximo endereço em <em className="text-accent-600">{city.name}</em>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-muted sm:text-lg">
              Anúncios de corretores com CRECI conferido e de proprietários, com o preço comparado ao do bairro.
              Imóvel que não é confirmado sai do ar.
            </p>
            <div className="mt-8">
              <HeroSearch
                cities={cities.map(({ slug, name, uf }) => ({ slug, name, uf }))}
                neighborhoodsByCity={neighborhoodsByCity}
                initialCity={city.slug}
              />
            </div>
          </div>
          <BlocksIllustration className="hidden w-full lg:block" />
        </div>
      </section>

      {featured.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-14" aria-labelledby="destaques">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="destaques" className="text-3xl font-medium">Em destaque em {city.name}</h2>
              <p className="text-sm text-muted">
                Anúncios destacados por corretores assinantes.{" "}
                <Link href="/como-ordenamos" className="underline">Como funciona</Link>
              </p>
            </div>
            <Link href={`/busca?cidade=${city.slug}`} className="text-sm font-medium text-brand-700 underline underline-offset-4">Ver todos</Link>
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((l, i) => (
              <ListingCard key={l.id} listing={l} favorite={favs.has(l.id)} priority={i < 3} />
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-4 pt-14" aria-labelledby="recentes">
        <h2 id="recentes" className="text-3xl font-medium">Anunciados recentemente</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {recent.map((l) => (
            <ListingCard key={l.id} listing={l} favorite={favs.has(l.id)} showBand={false} />
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-20" aria-labelledby="diferenciais">
        <h2 id="diferenciais" className="max-w-xl text-3xl font-medium">Feito para quem compra e para quem anuncia</h2>
        <div className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: IconShield, title: "Corretor verificado", text: "Conferimos o CRECI de cada corretor antes de os anúncios irem ao ar." },
            { icon: IconPhone, title: "Contato confirmado", text: "Quem pede contato confirma o telefone por código. Menos lead falso para o corretor." },
            { icon: IconCheck, title: "Anúncio sempre atual", text: "Sem confirmação de disponibilidade a cada 30 dias, o anúncio sai do ar sozinho." },
            { icon: IconShare, title: "Vitrine sem concorrentes", text: "O link que o corretor envia ao cliente mostra só os imóveis dele." },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="border-t border-brand-900 pt-4">
              <Icon size={22} className="text-brand-700" />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-16">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl bg-brand-900 p-8 text-paper sm:p-10">
            <p className="text-sm font-medium text-accent-300">Para corretores e imobiliárias</p>
            <h2 className="mt-2 text-3xl font-medium text-paper">Anuncie sem pagar por lead</h2>
            <p className="mt-2 text-brand-100">
              Assinatura mensal com preço fixo, plano gratuito para começar e leads com telefone confirmado.
              Programa Fundador: os {RULES.founderSlots} primeiros corretores verificados ganham o plano Destaque por {RULES.founderMonths} meses.
            </p>
            <div className="mt-5"><FounderCounter tone="dark" /></div>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link href="/cadastrar?perfil=corretor" className="inline-block rounded-lg bg-accent-400 px-5 py-3 font-semibold text-ink hover:bg-accent-300">
                Começar grátis
              </Link>
              <Link href="/planos" className="font-medium text-paper underline underline-offset-4">Ver planos</Link>
            </div>
          </div>
          <div className="rounded-2xl bg-surface p-8 sm:p-10">
            <p className="text-sm font-medium text-brand-700">Para proprietários</p>
            <h2 className="mt-2 text-3xl font-medium">Venda ou alugue o seu imóvel direto</h2>
            <p className="mt-2 text-muted">Um anúncio ativo por uma assinatura mensal acessível, com selo &quot;Direto com o proprietário&quot;.</p>
            <Link href="/cadastrar?perfil=proprietario" className="mt-6 inline-block rounded-lg bg-brand-900 px-5 py-3 font-semibold text-paper hover:bg-brand-800">
              Anunciar meu imóvel
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
