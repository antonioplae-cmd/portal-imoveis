import Link from "next/link";
import { SITE } from "@/config/site";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="font-bold text-brand-900">{SITE.name}</p>
          <p className="mt-2 text-muted">{SITE.tagline}.</p>
        </div>
        <div>
          <p className="font-semibold">Buscar</p>
          <ul className="mt-2 space-y-1 text-muted">
            <li><Link className="hover:text-ink" href="/busca?finalidade=venda">Imóveis à venda</Link></li>
            <li><Link className="hover:text-ink" href="/busca?finalidade=aluguel">Imóveis para alugar</Link></li>
            <li><Link className="hover:text-ink" href="/como-ordenamos">Como ordenamos os anúncios</Link></li>
            <li><Link className="hover:text-ink" href="/planos">Planos e preços</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold">Anunciar</p>
          <ul className="mt-2 space-y-1 text-muted">
            <li><Link className="hover:text-ink" href="/cadastrar?perfil=corretor">Sou corretor</Link></li>
            <li><Link className="hover:text-ink" href="/cadastrar?perfil=proprietario">Sou proprietário</Link></li>
            <li><Link className="hover:text-ink" href="/cadastrar?perfil=investidor">Sou investidor</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold">Institucional</p>
          <ul className="mt-2 space-y-1 text-muted">
            <li><span>Termos de uso (em breve)</span></li>
            <li><span>Política de privacidade (em breve)</span></li>
          </ul>
        </div>
      </div>
      <p className="border-t border-line py-4 text-center text-xs text-muted">
        © {new Date().getFullYear()} {SITE.name}
      </p>
    </footer>
  );
}
