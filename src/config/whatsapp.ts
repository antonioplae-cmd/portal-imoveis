/**
 * Modelos de mensagem do WhatsApp. Cada um precisa ser cadastrado e aprovado na Meta com o MESMO nome,
 * idioma pt_BR e o mesmo texto (passo a passo em docs/WHATSAPP.md). {{1}}, {{2}}... são preenchidos pelo site.
 * Mudou o texto aqui? Cadastre de novo na Meta antes do deploy.
 */
export const WHATSAPP_TEMPLATES = {
  newLead: {
    name: "novo_contato",
    category: "UTILITY",
    text: 'Novo contato: {{1}} quer falar sobre o imóvel "{{2}}". O telefone foi confirmado por código. Veja o contato em {{3}}\n\nPara não receber mais avisos aqui, responda SAIR.',
    example: ["Maria Souza", "Apartamento de 2 quartos em Pinheiros", "https://seusite.com.br/painel/leads"],
  },
  visitRequested: {
    name: "pedido_de_visita",
    category: "UTILITY",
    text: 'Pedido de visita: {{1}} (identidade confirmada) quer visitar o imóvel "{{2}}" em {{3}}. Confirme ou recuse em {{4}}\n\nPara não receber mais avisos aqui, responda SAIR.',
    example: ["Maria Souza", "Apartamento de 2 quartos em Pinheiros", "ter., 8 de dez. às 10:00", "https://seusite.com.br/painel/visitas"],
  },
  listingExpiring: {
    name: "anuncio_expirando",
    category: "UTILITY",
    text: 'O anúncio "{{1}}" sai do ar em {{2}} se não for confirmado. Confirme que ainda está disponível em {{3}}\n\nPara não receber mais avisos aqui, responda SAIR.',
    example: ["Apartamento de 2 quartos em Pinheiros", "10/12/2026", "https://seusite.com.br/painel/imoveis"],
  },
} as const;

export type WhatsAppTemplateKey = keyof typeof WHATSAPP_TEMPLATES;

/** Autorização para avisos pelo WhatsApp (LGPD e política da Meta: só com opt-in explícito) */
export const WHATSAPP_CONSENT = {
  purpose: "whatsapp_notifications",
  version: "2026-12-whatsapp-1",
  text: (phone: string) =>
    `Aceito receber pelo WhatsApp, no número ${phone}, avisos sobre os meus anúncios: contatos novos, pedidos de visita e anúncios perto de sair do ar. ` +
    `Posso parar a qualquer momento no painel ou respondendo SAIR.`,
  optOutReply: "Pronto: você não vai mais receber avisos por aqui. Para voltar, ligue os avisos em Meu cadastro, no painel do site.",
} as const;
