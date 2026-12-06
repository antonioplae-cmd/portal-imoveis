import { LISTING_RULES } from "@/config/rules";

export const AMENITIES = [
  "Varanda", "Varanda gourmet", "Piscina", "Academia", "Churrasqueira", "Salão de festas", "Portaria 24h",
  "Elevador", "Playground", "Pet friendly", "Ar-condicionado", "Armários planejados", "Lavanderia", "Bicicletário",
  "Quintal", "Jardim", "Mobiliado", "Próximo ao metrô",
] as const;
export type Amenity = (typeof AMENITIES)[number];

/** "Próximo ao metrô" → "proximo-ao-metro" (usado na URL da busca) */
export function amenitySlug(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
export const AMENITY_BY_SLUG: Record<string, Amenity> = Object.fromEntries(AMENITIES.map((a) => [amenitySlug(a), a]));

export const WIZARD_STEPS = [
  { key: "tipo", label: "Tipo" },
  { key: "local", label: "Localização" },
  { key: "detalhes", label: "Características" },
  { key: "fotos", label: "Fotos" },
  { key: "preco", label: "Preço" },
  { key: "texto", label: "Título e descrição" },
  { key: "revisar", label: "Revisar" },
] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number]["key"];

export function isWizardStep(v: string): v is WizardStep {
  return WIZARD_STEPS.some((s) => s.key === v);
}

export function nextStep(step: WizardStep): WizardStep {
  const i = WIZARD_STEPS.findIndex((s) => s.key === step);
  return WIZARD_STEPS[Math.min(i + 1, WIZARD_STEPS.length - 1)].key;
}

/** "R$ 1.250.000,50" / "1250000" / "1.250.000" → centavos. Null se vazio ou inválido. */
export function parseBRLToCents(value: string | null | undefined): number | null {
  if (!value) return null;
  let v = value.replace(/[R$\s]/g, "");
  if (!v) return null;
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}

export function centsToInput(cents: number | null | undefined): string {
  if (!cents) return "";
  const reais = cents / 100;
  return Number.isInteger(reais) ? reais.toLocaleString("pt-BR") : reais.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
}

/** Hash simples e estável (FNV-1a) para derivar números a partir do id */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Ponto público quando o endereço exato fica oculto: deslocado de 150 a 300 m numa direção
 * que depende do id do anúncio (estável entre edições, sem revelar o ponto real).
 */
export function approximatePoint(lat: number, lng: number, seed: string): { lat: number; lng: number } {
  const h = hash32(seed);
  const angle = ((h % 3600) / 3600) * 2 * Math.PI;
  const distance = 150 + ((h >>> 12) % 151);
  const dLat = (distance * Math.cos(angle)) / 111_320;
  const dLng = (distance * Math.sin(angle)) / (111_320 * Math.cos((lat * Math.PI) / 180));
  return { lat: lat + dLat, lng: lng + dLng };
}

/** Distância aproximada em metros (haversine) */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function pointEwkt(p: { lat: number; lng: number }): string {
  return `SRID=4326;POINT(${p.lng.toFixed(7)} ${p.lat.toFixed(7)})`;
}

export function normalizeAddress(street: string, number: string, cep: string): string {
  return `${street} ${number} ${cep.replace(/\D/g, "")}`
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(rua|r|avenida|av|alameda|al|travessa|tv)\b\.?/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type DraftShape = {
  property_type: string | null;
  neighborhood_id: string | null;
  geom_public: unknown;
  area_m2: number | null;
  photo_count: number;
  price_cents: number | null;
  title: string | null;
  description: string;
};

/** Etapas que ainda faltam para publicar (mesmas regras de publish_listing no banco) */
export function missingSteps(l: DraftShape): WizardStep[] {
  const missing: WizardStep[] = [];
  if (!l.neighborhood_id || !l.geom_public) missing.push("local");
  if (!l.area_m2) missing.push("detalhes");
  if (l.photo_count < LISTING_RULES.minPhotos) missing.push("fotos");
  if (!l.price_cents) missing.push("preco");
  if (!l.title || l.description.length < LISTING_RULES.minDescription) missing.push("texto");
  return missing;
}

export const PUBLISH_ERROR: Record<string, string> = {
  not_found: "Anúncio não encontrado.",
  invalid_status: "Este anúncio não pode ser publicado no estado atual.",
  creci_not_approved: "Seu CRECI ainda não foi aprovado. O anúncio fica salvo e você publica assim que a verificação terminar.",
  owner_incomplete: "Complete o cadastro de proprietário (CPF, celular confirmado e declaração) antes de publicar.",
  incomplete: "Ainda faltam informações para publicar.",
  no_plan: "Você não tem um plano ativo para publicar. Assine um plano em Assinatura, no painel.",
  plan_limit: "Você atingiu o limite de anúncios ativos do seu plano. Pause um anúncio ou troque de plano em Assinatura.",
  not_active: "Só anúncios no ar podem ser destacados.",
  already_boosted: "Este anúncio já está em destaque.",
  plan_has_no_boosts: "Seu plano não inclui destaques.",
  quota_exceeded: "Você já usou todos os destaques desta semana. A cota renova na segunda-feira.",
};
