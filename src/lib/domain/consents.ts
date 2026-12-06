/** Textos de consentimento versionados (o texto exato aceito fica gravado em consents) */
export const OWNERSHIP_DECLARATION = {
  version: "2026-12-05",
  text: "Declaro que sou proprietário(a) do imóvel que vou anunciar, ou que tenho autorização por escrito do proprietário, e que as informações do anúncio são verdadeiras.",
} as const;

export const CRECI_DECLARATION = {
  version: "2026-12-05",
  text: "Declaro que o CRECI informado é meu, está ativo e que os documentos enviados são verdadeiros.",
} as const;

export function leadConsent(advertiserName: string) {
  return {
    version: "2026-12-05",
    text: `Autorizo o envio do meu nome, telefone e mensagem para ${advertiserName}, que poderá entrar em contato comigo sobre este imóvel por telefone ou WhatsApp.`,
  } as const;
}

export const VISITOR_IDENTITY_CONSENT = {
  version: "2026-12-10",
  text: "Autorizo o portal a conferir minha identidade com o CPF, a data de nascimento, a foto do documento e a selfie enviados. Sei que meu nome e minha selfie serão mostrados aos anunciantes dos imóveis que eu agendar, que o proprietário do imóvel verá meu primeiro nome e a confirmação da identidade para autorizar a visita, e que meu CPF não será mostrado a ninguém.",
} as const;

export const BACKGROUND_CONSENT = {
  version: "2026-12-09",
  text: "Autorizo o portal a consultar meus antecedentes criminais com os dados informados, por meio de um serviço contratado, só para liberar visitas a imóveis cujo anunciante exige essa conferência. O anunciante vê apenas que a conferência foi feita, sem detalhes. O resultado vale por 90 dias.",
} as const;
