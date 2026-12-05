/**
 * Planos e preços: a fonte da verdade.
 * O deploy (scripts/db-deploy.ts) copia estes valores para a tabela `plans`.
 * Para mudar um preço ou limite, altere aqui e publique de novo.
 *
 * Arquivo sem imports de aliases (@/...) porque também roda nos scripts.
 */
export type PlanAudience = "broker" | "owner" | "investor";
export type BoostBand = "none" | "home" | "destaque" | "topo";

export type PlanConfig = {
  id: string;
  audience: PlanAudience;
  name: string;
  priceCents: number;
  /** null = ilimitado */
  maxActiveListings: number | null;
  weeklyBoosts: number;
  boostBand: BoostBand;
  feedVideos: boolean;
  feedPriority: number;
  maxSeats: number | null;
  /** Investidor: cidades acompanhadas; null = ilimitado */
  maxCities: number | null;
  alertFrequency: "daily" | "immediate" | null;
  sortOrder: number;
  /** Linhas exibidas na página de planos */
  highlights: string[];
};

export const PLANS: PlanConfig[] = [
  {
    id: "gratis", audience: "broker", name: "Grátis", priceCents: 0,
    maxActiveListings: 5, weeklyBoosts: 0, boostBand: "none", feedVideos: false, feedPriority: 0,
    maxSeats: 1, maxCities: null, alertFrequency: null, sortOrder: 10,
    highlights: ["5 anúncios ativos", "Posição padrão na busca", "Contatos sem custo por lead"],
  },
  {
    id: "essencial", audience: "broker", name: "Essencial", priceCents: 9900,
    maxActiveListings: 30, weeklyBoosts: 2, boostBand: "home", feedVideos: true, feedPriority: 1,
    maxSeats: 1, maxCities: null, alertFrequency: null, sortOrder: 20,
    highlights: ["30 anúncios ativos", "2 destaques por semana na home da cidade", "Vídeos no feed"],
  },
  {
    id: "destaque", audience: "broker", name: "Destaque", priceCents: 24900,
    maxActiveListings: 100, weeklyBoosts: 10, boostBand: "destaque", feedVideos: true, feedPriority: 2,
    maxSeats: 1, maxCities: null, alertFrequency: null, sortOrder: 30,
    highlights: ["100 anúncios ativos", "10 destaques por semana na faixa \"Destaque\" da busca", "Vídeos no feed com prioridade"],
  },
  {
    id: "topo", audience: "broker", name: "Topo", priceCents: 49900,
    maxActiveListings: null, weeklyBoosts: 30, boostBand: "topo", feedVideos: true, feedPriority: 3,
    maxSeats: 1, maxCities: null, alertFrequency: null, sortOrder: 40,
    highlights: ["Anúncios ilimitados", "30 destaques por semana na faixa \"Topo\" da busca e da home", "Vídeos no feed com prioridade máxima"],
  },
  {
    id: "imobiliaria", audience: "broker", name: "Imobiliária", priceCents: 99000,
    maxActiveListings: null, weeklyBoosts: 50, boostBand: "topo", feedVideos: true, feedPriority: 3,
    maxSeats: 10, maxCities: null, alertFrequency: null, sortOrder: 50,
    highlights: ["Anúncios ilimitados, até 10 corretores", "50 destaques por semana, divididos pela equipe", "Rodízio de contatos entre os corretores"],
  },
  {
    id: "proprietario", audience: "owner", name: "Proprietário", priceCents: 3900,
    maxActiveListings: 1, weeklyBoosts: 0, boostBand: "none", feedVideos: false, feedPriority: 0,
    maxSeats: 1, maxCities: null, alertFrequency: null, sortOrder: 60,
    highlights: ["1 anúncio ativo do seu próprio imóvel", "Selo \"Direto com o proprietário\"", "Contatos com telefone confirmado"],
  },
  {
    id: "radar", audience: "investor", name: "Radar", priceCents: 4900,
    maxActiveListings: null, weeklyBoosts: 0, boostBand: "none", feedVideos: false, feedPriority: 0,
    maxSeats: null, maxCities: 1, alertFrequency: "daily", sortOrder: 70,
    highlights: ["Alertas diários de imóveis abaixo da média", "1 cidade"],
  },
  {
    id: "investidor", audience: "investor", name: "Investidor", priceCents: 14900,
    maxActiveListings: null, weeklyBoosts: 0, boostBand: "none", feedVideos: false, feedPriority: 0,
    maxSeats: null, maxCities: 5, alertFrequency: "immediate", sortOrder: 80,
    highlights: ["Até 5 cidades", "Alertas imediatos", "Análise de preço detalhada por IA"],
  },
  {
    id: "profissional", audience: "investor", name: "Profissional", priceCents: 39900,
    maxActiveListings: null, weeklyBoosts: 0, boostBand: "none", feedVideos: false, feedPriority: 0,
    maxSeats: null, maxCities: null, alertFrequency: "immediate", sortOrder: 90,
    highlights: ["Cidades ilimitadas", "Relatório por imóvel", "Exportação de dados"],
  },
];

export const FOUNDER_PLAN_ID = "destaque";

export function planById(id: string): PlanConfig | undefined {
  return PLANS.find((p) => p.id === id);
}

export function plansFor(audience: PlanAudience): PlanConfig[] {
  return PLANS.filter((p) => p.audience === audience).sort((a, b) => a.sortOrder - b.sortOrder);
}
