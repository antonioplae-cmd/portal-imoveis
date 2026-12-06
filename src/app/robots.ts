import type { MetadataRoute } from "next";
import { SITE } from "@/config/site";

/** Áreas logadas e fluxos de conta ficam fora dos buscadores. Versão de teste: nada é indexado. */
export default function robots(): MetadataRoute.Robots {
  if (SITE.isPreview) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/painel", "/admin", "/conta", "/api", "/auth", "/assinar", "/entrar", "/cadastrar", "/investidor", "/favoritos", "/visitas", "/visita", "/convite"],
    },
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
