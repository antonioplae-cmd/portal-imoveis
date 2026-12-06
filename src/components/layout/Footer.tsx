import Link from "next/link";
import { SITE } from "@/config/site";
import { Logo } from "@/components/brand/Logo";
import { getCities } from "@/lib/data/listings";
import { locationUrl } from "@/lib/urls";

export async function Footer() {
  const cities = await getCities();
  return (
    <footer className="mt-20 print:hidden bg-brand-900 text-brand-100">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo tone="dark" />
          <p className="mt-4 max-w-xs text-brand-200">{SITE.tagline}.</p>
        </div>
        <div>
          <p className="font-medium text-paper">Buscar</p>
          <ul className="mt-2 space-y-1 text-brand-200">
            {cities.map((c) => (
              <li key={c.slug} className="space-x-1">
                <span>{c.name}:</span>
                <Link className="hover:text-paper hover:underline" href={locationUrl("sale", c.slug)}>venda</Link>
                <span aria-hidden>·</span>
                <Link className="hover:text-paper hover:underline" href={locationUrl("rent", c.slug)}>aluguel</Link>
              </li>
            ))}
            <li><Link className="hover:text-paper hover:underline" href="/feed">Vídeos dos imóveis</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/planos">Planos e preços</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-medium text-paper">Anunciar</p>
          <ul className="mt-2 space-y-1 text-brand-200">
            <li><Link className="hover:text-paper hover:underline" href="/para-corretores">Para corretores</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/cadastrar?perfil=proprietario">Sou proprietário</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/para-investidores">Para investidores</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-medium text-paper">Institucional</p>
          <ul className="mt-2 space-y-1 text-brand-200">
            <li><Link className="hover:text-paper hover:underline" href="/termos">Termos de uso</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/privacidade">Política de privacidade</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/como-ordenamos">Como ordenamos os anúncios</Link></li>
          </ul>
        </div>
      </div>
      <p className="border-t border-brand-800 py-5 text-center text-xs text-brand-300">
        © {new Date().getFullYear()} {SITE.name}
      </p>
    </footer>
  );
}
