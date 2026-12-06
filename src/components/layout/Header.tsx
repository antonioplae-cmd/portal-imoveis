import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { getCurrentUser } from "@/lib/data/auth";
import { IconHeart, IconMenu, IconUser } from "@/components/ui/icons";
import { signOut } from "@/app/(site)/(auth)/actions";

const NAV = [
  { href: "/busca?finalidade=venda", label: "Comprar" },
  { href: "/busca?finalidade=aluguel", label: "Alugar" },
  { href: "/feed", label: "Vídeos" },
  { href: "/cadastrar?perfil=corretor", label: "Para corretores" },
  { href: "/cadastrar?perfil=proprietario", label: "Anunciar meu imóvel" },
  { href: "/planos", label: "Planos" },
];

export async function Header() {
  const user = await getCurrentUser();

  return (
    <header className="sticky top-0 z-40 print:hidden border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
        <Logo />
        <nav aria-label="Principal" className="ml-8 hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="rounded-md px-3 py-2 text-[0.9375rem] text-ink/80 hover:text-ink hover:underline hover:underline-offset-4">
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
                {user.role === "investor" && (
                  <Link href="/investidor/oportunidades" className="block rounded px-3 py-2 text-sm font-semibold hover:bg-surface">Área do investidor</Link>
                )}
                <Link href="/conta/visitas" className="block rounded px-3 py-2 text-sm hover:bg-surface">Minhas visitas</Link>
                <Link href="/conta/alertas" className="block rounded px-3 py-2 text-sm hover:bg-surface">Buscas salvas</Link>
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
            <Link href="/entrar" className="rounded-md bg-brand-900 px-4 py-2 text-sm font-medium text-paper hover:bg-brand-800">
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
