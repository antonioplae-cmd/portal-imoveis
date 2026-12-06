import Link from "next/link";
import { SITE } from "@/config/site";
import { Logo } from "@/components/brand/Logo";

export function Footer() {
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
            <li><Link className="hover:text-paper hover:underline" href="/busca?finalidade=venda">Imóveis à venda</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/busca?finalidade=aluguel">Imóveis para alugar</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/como-ordenamos">Como ordenamos os anúncios</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/planos">Planos e preços</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-medium text-paper">Anunciar</p>
          <ul className="mt-2 space-y-1 text-brand-200">
            <li><Link className="hover:text-paper hover:underline" href="/cadastrar?perfil=corretor">Sou corretor</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/cadastrar?perfil=proprietario">Sou proprietário</Link></li>
            <li><Link className="hover:text-paper hover:underline" href="/cadastrar?perfil=investidor">Sou investidor</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-medium text-paper">Institucional</p>
          <ul className="mt-2 space-y-1 text-brand-200">
            <li><span>Termos de uso (em breve)</span></li>
            <li><span>Política de privacidade (em breve)</span></li>
          </ul>
        </div>
      </div>
      <p className="border-t border-brand-800 py-5 text-center text-xs text-brand-300">
        © {new Date().getFullYear()} {SITE.name}
      </p>
    </footer>
  );
}
