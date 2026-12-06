import { getCurrentUser } from "@/lib/data/auth";
import { getCities } from "@/lib/data/listings";
import { getInvestorPlan, hasExport, opportunities } from "@/lib/data/investor";
import { parseOpportunityParams } from "@/lib/investor/params";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { listingUrl } from "@/lib/urls";
import { SITE } from "@/config/site";

/** Plano Profissional: oportunidades em CSV (abre no Excel e no Google Planilhas) */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Entre na sua conta", { status: 401 });
  const plan = await getInvestorPlan();
  if (!hasExport(plan)) return new Response("Disponível no plano Profissional", { status: 403 });

  const cities = await getCities();
  const raw = Object.fromEntries(new URL(request.url).searchParams);
  const f = { ...parseOpportunityParams(raw, cities.map((c) => c.slug)), page: 1 };
  const { items } = await opportunities(f, 1000);

  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // Evita fórmula no Excel (=, +, -, @) e escapa aspas
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ["Código", "Título", "Tipo", "Bairro", "Cidade", "Preço (R$)", "Área (m²)", "Quartos", "R$/m²", "Mediana do bairro (R$/m²)", "Desconto (%)", "Comparáveis", "Link"];
  const rows = items.map((l) => [
    l.id.slice(0, 8).toUpperCase(),
    l.title,
    PROPERTY_TYPE_LABEL[l.property_type],
    l.neighborhood_name,
    l.city_name,
    (l.price_cents / 100).toFixed(2),
    l.area_m2,
    l.bedrooms,
    Number(l.price_per_m2).toFixed(2),
    l.price_median_m2 != null ? Number(l.price_median_m2).toFixed(2) : "",
    l.discount_pct,
    l.price_comparables,
    new URL(listingUrl(l), SITE.url).toString(),
  ]);
  // BOM + ponto e vírgula: o Excel em português abre direto com as colunas certas
  const csv = "﻿" + [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="oportunidades-${f.city}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
