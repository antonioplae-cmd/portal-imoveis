"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/investidor/oportunidades", label: "Oportunidades" },
  { href: "/investidor/alertas", label: "Meus alertas" },
  { href: "/investidor/assinatura", label: "Assinatura" },
];

export function InvestorNav() {
  const path = usePathname();
  return (
    <nav aria-label="Área do investidor" className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 pb-2 lg:mx-0 lg:flex-col lg:border-0 lg:px-0 print:hidden">
      {ITEMS.map((item) => {
        const active = path.startsWith(item.href) || (item.href === "/investidor/oportunidades" && path.startsWith("/investidor/imovel"));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-brand-50 text-brand-900" : "text-muted hover:bg-surface hover:text-ink"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
