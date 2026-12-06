/** Regras de negócio configuráveis (valores usados pelo domínio e pela interface). */
export const RULES = {
  /** Dias até o anúncio precisar de nova confirmação de disponibilidade */
  confirmationDays: 30,
  /** Selo de preço */
  priceBadge: {
    minComparables: 5,
    belowRatio: 0.85,
    aboveRatio: 1.15,
  },
  /** Faixas pagas por página de resultados */
  search: {
    pageSize: 24,
    topoPerPage: 3,
    destaquePerPage: 3,
  },
  /** Deslocamento do ponto no mapa quando o endereço exato é ocultado */
  approximateRadiusMeters: 350,
  /** Programa Fundador */
  founderSlots: 100,
  founderMonths: 3,
} as const;

/** Anúncio: requisitos para publicar (conferidos também no banco, em publish_listing) */
export const LISTING_RULES = {
  minPhotos: 3,
  maxPhotos: 30,
  minDescription: 80,
  maxDescription: 5000,
  titleMin: 10,
  titleMax: 120,
  /** Avisar por e-mail N dias antes de expirar */
  expiryReminderDays: 3,
  boostDays: 7,
  /** Lado maior das fotos depois de reduzidas no navegador */
  photoMaxSide: 1920,
  /** Vídeo: um por anúncio, até 60 s e 50 MB (limite de arquivo do Supabase grátis) */
  videoMaxSeconds: 60,
  videoMaxMb: 50,
} as const;

/** Código de verificação por telefone */
export const OTP_RULES = {
  codeLength: 6,
  ttlMinutes: 10,
  maxAttempts: 5,
  maxSendsPerPhonePerHour: 3,
  /** Ajustável por ambiente (testes locais enviam muitos códigos do mesmo IP) */
  maxSendsPerIpPerHour: Number(process.env.OTP_MAX_SENDS_PER_IP_HOUR ?? 10),
  /** Telefone confirmado fica lembrado neste navegador por N dias */
  rememberDays: 30,
} as const;

/**
 * Login, cadastro e recuperação de senha. O Supabase também limita por IP, mas as chamadas saem
 * do servidor (o IP é o da Vercel), então o limite por pessoa é feito aqui. Ajustável por ambiente.
 */
export const AUTH_RULES = {
  /** Tentativas de login por IP a cada 10 minutos */
  maxLoginsPerIp: Number(process.env.AUTH_MAX_LOGINS_PER_IP ?? 30),
  /** Senhas erradas por e-mail a cada 15 minutos antes de bloquear */
  maxFailuresPerEmail: 8,
  /** Contas novas por IP por hora */
  maxSignupsPerIp: Number(process.env.AUTH_MAX_SIGNUPS_PER_IP ?? 10),
  /** Pedidos de nova senha: por e-mail e por IP, por hora */
  maxResetsPerEmail: 3,
  maxResetsPerIp: 10,
  minPasswordLength: 8,
} as const;

/** Contato público do corretor (botão "Ver telefone") */
export const BROKER_CONTACT_RULES = {
  /** Aberturas por IP por hora: acima disso parece coleta automática de telefones */
  maxRevealsPerIpPerHour: 30,
} as const;

export const LEAD_RULES = {
  /** Mesmo telefone + mesmo anunciante dentro deste prazo = agrupado no lead anterior */
  dedupDays: 30,
  maxLeadsPerPhonePerDay: 20,
} as const;

/** Sugestões de texto com IA por anunciante por dia */
export const AI_RULES = {
  maxSuggestionsPerDay: 30,
  /** Busca com IA: pedidos por IP por hora; acima disso, usa o leitor de palavras-chave */
  maxSearchesPerIpPerHour: 30,
  /** Análise de preço por IA (investidor): pedidos por pessoa por dia */
  maxAnalysesPerDay: 20,
} as const;
