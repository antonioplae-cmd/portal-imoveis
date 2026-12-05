const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** R$ 1.250.000 (a partir de centavos) */
export function formatBRL(cents: number | null | undefined): string {
  if (cents == null) return "";
  return brl.format(cents / 100);
}

/** R$ 1,2 mi / R$ 850 mil, para marcadores do mapa */
export function formatBRLShort(cents: number): string {
  const v = cents / 100;
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (v >= 1_000) return `R$ ${Math.round(v / 1_000)} mil`;
  return `R$ ${num.format(v)}`;
}

export function formatArea(m2: number): string {
  return `${num.format(m2)} m²`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "há 3 dias", "hoje" */
export function relativeDays(iso: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  return `há ${days} dias`;
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Data no horário de Brasília (dd/mm/aaaa) */
export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value.length === 10 ? `${value}T12:00:00-03:00` : value) : value;
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}
