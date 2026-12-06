/** Motivos de denúncia de anúncio (enum report_reason no banco) */
export const REPORT_REASONS = {
  fake: "Anúncio falso ou golpe",
  sold: "Já foi vendido ou alugado",
  wrong_price: "Preço errado",
  wrong_photos: "Fotos não são deste imóvel",
  offensive: "Conteúdo ofensivo",
  other: "Outro motivo",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export const MODERATION_RULES = {
  /** Denúncias por pessoa por dia */
  maxReportsPerDay: 10,
  /** Fotos com distância de Hamming até este valor contam como a mesma foto */
  photoHammingMax: 6,
} as const;

export const DUPLICATE_REASON_LABEL: Record<string, string> = {
  address: "Mesmo endereço, área e quartos",
  photo: "Fotos iguais ou quase iguais",
  both: "Mesmo endereço e mesmas fotos",
};
