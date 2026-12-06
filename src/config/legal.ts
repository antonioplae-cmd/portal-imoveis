/**
 * Dados da empresa para os Termos de uso e a Política de privacidade.
 * PREENCHA antes de lançar e leve os textos (src/app/(site)/termos e privacidade) para revisão de um advogado.
 * Quando o texto mudar, troque a versão: os aceites novos ficam registrados com ela em `consents`.
 */
export const LEGAL = {
  /** Versão dos textos aceitos no cadastro */
  version: "2026-12-rascunho",
  updatedAt: "6 de dezembro de 2026",
  companyName: process.env.NEXT_PUBLIC_LEGAL_COMPANY || "[RAZÃO SOCIAL DA EMPRESA]",
  cnpj: process.env.NEXT_PUBLIC_LEGAL_CNPJ || "[CNPJ]",
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS || "[ENDEREÇO DA SEDE]",
  /** Encarregado pelo tratamento de dados pessoais (DPO), art. 41 da LGPD */
  dpoName: process.env.NEXT_PUBLIC_LEGAL_DPO_NAME || "[NOME DO ENCARREGADO]",
  dpoEmail: process.env.NEXT_PUBLIC_LEGAL_DPO_EMAIL || "privacidade@[seu-dominio]",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "contato@[seu-dominio]",
  /** Foro para disputas */
  forum: process.env.NEXT_PUBLIC_LEGAL_FORUM || "[CIDADE - UF]",
  /** Ainda é rascunho? Mostra o aviso no topo das páginas */
  isDraft: process.env.NEXT_PUBLIC_LEGAL_REVIEWED !== "1",
} as const;
