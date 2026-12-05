import Link from "next/link";
import { SITE } from "@/config/site";
import { getCurrentUser } from "@/lib/data/auth";
import { IconHeart, IconMenu, IconUser } from "@/components/ui/icons";
import { signOut } from "@/app/(site)/(auth)/actions";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`flex items-center gap-2 font-bold text-brand-900 ${className}`}>
      <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-brand-900 text-white">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
          <path d="m3 11 9-7 9 7v9H3z" />
          <path d="M10 20v-5h4v5" />
        </svg>
      </span>
      <span className="text-sm sm:text-base">{SITE.name}</span>
    </Link>
  );
}

const NAV = [
  { href: "/busca?finalidade=venda", label: "Comprar" },
  { href: "/busca?finalidade=aluguel", label: "Alugar" },
  { href: "/cadastrar?perfil=corretor", label: "Para corretores" },
  { href: "/cadastrar?perfil=proprietario", label: "Anunciar meu imóvel" },
  { href: "/planos", label: "Planos" },
];

export async function Header() {
  const user = await getCurrentUser();

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
        <Logo />
        <nav aria-label="Principal" className="ml-6 hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="rounded-md px-3 py-2 text-sm font-medium text-muted hover:bg-surface hover:text-ink">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Link href="/favoritos" className="flex items-center gap-1 rounded-md px-3 py-2 text-sm font-medium text-muted hover:bg-surface hover:text-ink">
            <IconHeart />
            <span className="hidden sm:inline">Favoritos</span>
          </Link>
          {user ? (
            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-surface">
                <IconUser />
                <span className="hidden max-w-32 truncate sm:inline">{user.fullName ?? user.email}</span>
              </summary>
              <div className="absolute right-0 mt-2 w-52 rounded-lg border border-line bg-white p-1 shadow-lg">
                {["broker", "owner", "agency_admin"].includes(user.role) && (
                  <Link href="/painel" className="block rounded px-3 py-2 text-sm font-semibold hover:bg-surface">Painel do anunciante</Link>
                )}
                {user.role === "admin" && (
                  <Link href="/admin" className="block rounded px-3 py-2 text-sm font-semibold hover:bg-surface">Administração</Link>
                )}
                <Link href="/conta" className="block rounded px-3 py-2 text-sm hover:bg-surface">Minha conta</Link>
                <Link href="/favoritos" className="block rounded px-3 py-2 text-sm hover:bg-surface">Favoritos</Link>
                <form action={signOut}>
                  <button className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-surface">Sair</button>
                </form>
              </div>
            </details>
          ) : (
            <Link href="/entrar" className="rounded-md bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">
              Entrar
            </Link>
          )}
          <details className="relative lg:hidden">
            <summary className="flex cursor-pointer list-none rounded-md p-2 hover:bg-surface" aria-label="Abrir menu">
              <IconMenu />
            </summary>
            <nav aria-label="Menu" className="absolute right-0 mt-2 w-60 rounded-lg border border-line bg-white p-1 shadow-lg">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className="block rounded px-3 py-2 text-sm hover:bg-surface">
                  {item.label}
                </Link>
              ))}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
