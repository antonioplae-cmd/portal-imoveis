import Link from "next/link";
import { SITE } from "@/config/site";

/**
 * Marca da Quadra: quatro lotes de uma quadra vista de cima, com um deles já virando casa.
 * Os lotes usam a cor do texto (currentColor); a casa usa a cor de argila.
 */
export function QuadraMark({ size = 28, className = "", house = "var(--color-accent-400)" }: { size?: number; className?: string; house?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={className}>
      <rect x="1" y="1" width="13" height="13" rx="1.5" fill="currentColor" />
      <rect x="18" y="1" width="13" height="13" rx="1.5" fill="currentColor" />
      <rect x="1" y="18" width="13" height="13" rx="1.5" fill="currentColor" />
      <path d="M18 24.6 24.5 18 31 24.6V31H18z" fill={house} />
    </svg>
  );
}

export function Logo({ className = "", tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  return (
    <Link
      href="/"
      aria-label={`${SITE.name}, página inicial`}
      className={`flex items-center gap-2.5 ${tone === "dark" ? "text-paper" : "text-brand-900"} ${className}`}
    >
      <QuadraMark size={26} />
      <span className="font-display text-[1.65rem] font-semibold leading-none tracking-tight lowercase">{SITE.name}</span>
    </Link>
  );
}
