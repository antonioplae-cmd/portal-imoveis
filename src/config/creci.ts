import type { Uf } from "@/lib/domain/creci";

/**
 * Páginas de consulta pública dos CRECIs regionais usadas na fila de verificação do admin.
 * Só entram endereços conferidos; para os demais estados o painel abre uma busca pelo
 * site oficial do regional. Para incluir um estado, adicione a URL aqui.
 */
export const CRECI_CONSULT_URL: Partial<Record<Uf, string>> = {
  SP: "https://www.crecisp.gov.br",
  ES: "https://crecies.gov.br/profissional-regularizado",
};

export function creciConsultUrl(uf: Uf, creci: string): string {
  return (
    CRECI_CONSULT_URL[uf] ??
    `https://www.google.com/search?q=${encodeURIComponent(`CRECI ${uf} consulta pública corretor ${creci} site:gov.br`)}`
  );
}
