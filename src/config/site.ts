/**
 * Nome e dados gerais da plataforma.
 * Para trocar o nome do site, mude apenas SITE.name.
 */
export const SITE = {
  name: "[NOME DA PLATAFORMA]",
  tagline: "Imóveis direto com quem anuncia, sem pagar por lead",
  description:
    "Portal de imóveis com corretores verificados, leads confirmados por telefone e preço comparado com o bairro.",
  defaultCitySlug: "sao-paulo",
  locale: "pt-BR",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
} as const;
