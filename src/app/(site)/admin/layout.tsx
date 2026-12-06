import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/data/admin";

export const metadata: Metadata = { title: "Administração", robots: { index: false } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <nav aria-label="Administração" className="mb-6 flex flex-wrap gap-2 text-sm">
        <Link href="/admin" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Início</Link>
        <Link href="/admin/creci" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Verificação de CRECI</Link>
        <Link href="/admin/anuncios" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Moderação de anúncios</Link>
        <Link href="/admin/denuncias" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Denúncias</Link>
        <Link href="/admin/duplicados" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Duplicados</Link>
        <Link href="/admin/leads-contestados" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Leads contestados</Link>
        <Link href="/admin/visitantes" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Visitantes</Link>
        <Link href="/admin/avaliacoes" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Avaliações</Link>
        <Link href="/admin/usuarios" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Usuários</Link>
        <Link href="/admin/planos" className="rounded-lg px-3 py-2 font-medium hover:bg-surface">Planos</Link>
      </nav>
      {children}
    </div>
  );
}
