import { normalizeBrPhone } from "./phone";

/**
 * Regras das visitas e das avaliações que a interface também precisa conhecer.
 * O banco confere tudo de novo (funções request_visit, submit_review etc.).
 */
export const VISIT_RULES = {
  /** Antecedência mínima e máxima do pedido */
  minHoursAhead: 2,
  maxDaysAhead: 60,
  /** Horário permitido (Brasília): das 7h às 20h */
  firstHour: 7,
  lastHour: 20,
  /** Consulta de antecedentes "nada consta" vale por 90 dias */
  backgroundValidDays: 90,
  /** No máximo 3 consultas de antecedentes por pessoa a cada 30 dias */
  maxBackgroundChecksPer30Days: 3,
  /** Nota média só aparece com pelo menos 3 avaliações */
  minReviewsToShowAverage: 3,
} as const;

export const VISIT_STATUS_LABEL = {
  requested: "Aguardando o anunciante",
  awaiting_owner: "Aguardando o proprietário",
  confirmed: "Confirmada",
  declined: "Recusada",
  cancelled: "Cancelada",
  done: "Realizada",
  no_show: "Não compareceu",
} as const;
export type VisitStatus = keyof typeof VISIT_STATUS_LABEL;

/** Mensagens dos erros levantados pelo banco */
export const VISIT_ERRORS: Record<string, string> = {
  VISIT_LOGIN: "Entre na sua conta para agendar.",
  VISIT_LISTING: "Este anúncio não está mais no ar.",
  VISIT_OWN_LISTING: "Você não pode agendar visita no seu próprio anúncio.",
  VISIT_CLOSED: "O anunciante não está recebendo pedidos de visita por aqui. Use o botão de contato.",
  VISIT_BLOCKED: "Sua conta não pode agendar visitas. Fale com o suporte.",
  VISIT_IDENTITY: "Confirme sua identidade antes de agendar.",
  VISIT_BACKGROUND: "Este anunciante pede a conferência de antecedentes antes da visita.",
  VISIT_TIME: "Escolha um horário entre 7h e 20h, com pelo menos 2 horas de antecedência e até 60 dias.",
  VISIT_DUPLICATE: "Você já tem uma visita marcada ou pedida para este imóvel.",
  VISIT_TOO_MANY: "Você já tem 5 pedidos de visita aguardando resposta. Espere as respostas ou cancele algum.",
  VISIT_NOT_FOUND: "Visita não encontrada.",
  VISIT_STATE: "Esta visita não pode mais ser alterada.",
  VISIT_OWNER_CONTACT: "Para confirmar, informe o nome e o celular ou o e-mail do proprietário do imóvel. Ele recebe um link para aprovar a visita.",
  OWNER_RESEND_LIMIT: "Este link já foi reenviado 5 vezes hoje. Fale com o proprietário por telefone.",
  OWNER_CONTACT_INVALID: "Confira os dados do proprietário: nome completo e um celular ou e-mail válido.",
  REPORT_REASON: "Conte o que aconteceu (pelo menos algumas palavras).",
  REVIEW_LOGIN: "Entre na sua conta para avaliar.",
  REVIEW_RATING: "Escolha uma nota de 1 a 5.",
  REVIEW_BROKER: "Só é possível avaliar corretores verificados.",
  REVIEW_NOT_ELIGIBLE: "Você pode avaliar o corretor depois de uma visita agendada pelo portal.",
  REVIEW_REMOVED: "Sua avaliação deste corretor foi removida pela moderação e não pode ser refeita.",
  REVIEW_NOT_FOUND: "Avaliação não encontrada.",
  CONTACT_INFO: "Não coloque telefone, e-mail ou links no texto: o contato acontece pelo portal.",
};

/** Prazo do link enviado ao proprietário (vence antes se a visita chegar antes) */
export const OWNER_LINK_DAYS = 7;

/** Erros da página do proprietário (link de aprovação) */
export const OWNER_LINK_ERRORS: Record<string, string> = {
  OWNER_LINK_INVALID: "Este link não é válido. Peça ao corretor um link novo.",
  OWNER_LINK_USED: "Esta visita já foi respondida por este link.",
  OWNER_LINK_EXPIRED: "Este link venceu ou a visita já não está aguardando aprovação.",
  OWNER_LINK_LIMIT: "Muitas tentativas. Espere alguns minutos e tente de novo.",
};

/** Fim do prazo do link: 7 dias ou o horário da visita, o que vier antes */
export function ownerLinkExpiry(now: Date, scheduledAt: Date): Date {
  return new Date(Math.min(now.getTime() + OWNER_LINK_DAYS * 86400_000, scheduledAt.getTime()));
}

/** Texto da mensagem que o corretor manda ao proprietário pelo WhatsApp */
export function ownerApprovalMessage(p: { ownerName: string; brokerName: string; listingTitle: string; when: string; url: string; siteName: string }): string {
  const first = p.ownerName.trim().split(/\s+/)[0];
  return `Olá, ${first}! Aqui é ${p.brokerName}. Uma pessoa com identidade confirmada pelo ${p.siteName} pediu para visitar o imóvel "${p.listingTitle}" em ${p.when}. Você autoriza? Responda por este link: ${p.url}`;
}

export function errorKey(message: string | undefined | null): string | null {
  const m = message ?? "";
  return Object.keys(VISIT_ERRORS).find((k) => m.includes(k)) ?? null;
}

/** Hora em Brasília (o Brasil não tem horário de verão desde 2019: UTC-3) */
function brasiliaHour(d: Date): number {
  return (d.getUTCHours() + 21) % 24;
}

/** Converte "2026-12-20T15:30" (horário de Brasília, vindo do input) para Date */
export function parseLocalDateTime(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Date -> "2026-12-20T15:30" no horário de Brasília (para inputs datetime-local) */
export function toLocalInput(d: Date): string {
  return new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 16);
}

/** Limites do campo de horário a partir de agora */
export function visitInputBounds(now: Date): { min: string; max: string } {
  // Arredonda para o próximo quarto de hora: o campo usa passos de 15 minutos a partir do mínimo
  const quarter = 15 * 60_000;
  const min = Math.ceil((now.getTime() + VISIT_RULES.minHoursAhead * 3600_000) / quarter) * quarter;
  return {
    min: toLocalInput(new Date(min)),
    max: toLocalInput(new Date(now.getTime() + VISIT_RULES.maxDaysAhead * 86400_000)),
  };
}

/** Mesmo teste do banco, para avisar antes de enviar */
export function visitTimeError(when: Date, now = new Date()): string | null {
  const ahead = when.getTime() - now.getTime();
  const h = brasiliaHour(when);
  if (ahead < VISIT_RULES.minHoursAhead * 3600_000 || ahead > VISIT_RULES.maxDaysAhead * 86400_000 || h < VISIT_RULES.firstHour || h >= VISIT_RULES.lastHour) {
    return VISIT_ERRORS.VISIT_TIME;
  }
  return null;
}

/** Maior de idade e data plausível */
export function isAdultBirthDate(value: string, now = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return false;
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < mo || (now.getUTCMonth() + 1 === mo && now.getUTCDate() < d)) age--;
  return age >= 18 && age <= 110;
}

/** Nome completo: pelo menos nome e sobrenome, só letras */
export function isFullName(value: string): boolean {
  const v = value.trim().replace(/\s+/g, " ");
  return v.length >= 5 && v.length <= 120 && v.split(" ").length >= 2 && /^[\p{L}' .-]+$/u.test(v);
}

/** "Maria Souza Lima" -> "Maria L." (mesma regra do banco, para prévias) */
export function shortName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Visitante";
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** Nota exibida: média com uma casa, só com avaliações suficientes */
export function ratingDisplay(average: number | string | null | undefined, reviews: number | null | undefined): { average: string; reviews: number } | null {
  const n = reviews ?? 0;
  if (average == null || n < VISIT_RULES.minReviewsToShowAverage) return null;
  return { average: Number(average).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }), reviews: n };
}

export type OwnerContact = { name: string; phone: string | null; email: string | null };

/**
 * Dados do proprietário informados pelo corretor. Tudo vazio = "não informado" (null).
 * Preenchido: nome com pelo menos duas palavras e celular brasileiro ou e-mail válido.
 */
export function parseOwnerContact(input: { name?: unknown; phone?: unknown; email?: unknown }): { ok: true; value: OwnerContact | null } | { ok: false } {
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  const rawPhone = String(input.phone ?? "").trim();
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!name && !rawPhone && !email) return { ok: true, value: null };
  if (name.length > 120 || !isFullName(name)) return { ok: false };
  const phone = rawPhone ? normalizeBrPhone(rawPhone) : null;
  if (rawPhone && !phone) return { ok: false };
  if (email && (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return { ok: false };
  if (!phone && !email) return { ok: false };
  return { ok: true, value: { name, phone, email: email || null } };
}
