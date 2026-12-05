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
