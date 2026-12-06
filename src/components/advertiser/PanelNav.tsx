"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/painel", label: "Visão geral" },
  { href: "/painel/imoveis", label: "Meus imóveis" },
  { href: "/painel/leads", label: "Contatos" },
  { href: "/painel/visitas", label: "Visitas" },
  { href: "/painel/avaliacoes", label: "Avaliações" },
  { href: "/painel/estatisticas", label: "Estatísticas" },
  { href: "/painel/assinatura", label: "Assinatura" },
  { href: "/painel/equipe", label: "Equipe" },
  { href: "/painel/cadastro", label: "Meu cadastro" },
];

export function PanelNav({ kind, showTeam }: { kind: "broker" | "owner"; showTeam: boolean }) {
  const path = usePathname();
  const items = ITEMS.filter((i) => (i.href !== "/painel/equipe" || showTeam) && (i.href !== "/painel/avaliacoes" || kind === "broker"));
  return (
    <nav aria-label="Painel" className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 pb-2 lg:mx-0 lg:flex-col lg:border-0 lg:px-0">
      {items.map((item) => {
        const active = item.href === "/painel" ? path === "/painel" : path.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-brand-50 text-brand-900" : "text-muted hover:bg-surface hover:text-ink"}`}
          >
            {kind === "owner" && item.href === "/painel/imoveis" ? "Meu imóvel" : item.label}
          </Link>
        );
      })}
    </nav>
  );
}
