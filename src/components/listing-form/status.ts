import type { ListingStatus } from "@/lib/domain/types";

export const LISTING_STATUS_LABEL: Record<ListingStatus, string> = {
  draft: "Rascunho",
  pending_review: "Em revisão",
  active: "No ar",
  paused: "Pausado",
  sold: "Vendido",
  rented: "Alugado",
  removed: "Removido",
};

export const PAUSED_REASON_LABEL: Record<string, string> = {
  expired: "expirou: confirme que ainda está disponível",
  manual: "pausado por você",
  plan_limit: "acima do limite do plano",
  moderation: "precisa de ajustes",
};
