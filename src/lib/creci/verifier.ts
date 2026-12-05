import "server-only";
import { normalizeCreci, type Uf } from "@/lib/domain/creci";

/**
 * Verificação do CRECI.
 *
 * O COFECI não oferece consulta pública automatizada: o Cadastro Nacional é sigiloso e a consulta
 * pública fica no site de cada CRECI regional. Por isso o provedor padrão é "manual": o cadastro
 * guarda número, estado, foto da carteira do CRECI e selfie, e a equipe confere na consulta oficial
 * do regional antes de aprovar.
 *
 * Para ligar uma consulta automática (serviço pago ou leitura do site regional), implemente
 * CreciVerifier e registre em getCreciVerifier(). O resultado automático só adianta a análise:
 * a aprovação continua exigindo que o nome do documento e da selfie batam com o cadastro,
 * porque um número válido pode pertencer a outra pessoa.
 */
export type CreciCheckStatus = "unverified" | "active" | "inactive" | "not_found" | "error";

export type CreciCheckResult = {
  status: CreciCheckStatus;
  source: string;
  checkedAt: string;
  /** Nome registrado no conselho, quando a fonte informa */
  registeredName?: string;
  details?: string;
};

export interface CreciVerifier {
  readonly id: string;
  check(input: { creci: string; uf: Uf; name: string }): Promise<CreciCheckResult>;
}

class ManualCreciVerifier implements CreciVerifier {
  readonly id = "manual";
  async check({ creci }: { creci: string; uf: Uf; name: string }): Promise<CreciCheckResult> {
    return {
      status: normalizeCreci(creci) ? "unverified" : "not_found",
      source: this.id,
      checkedAt: new Date().toISOString(),
      details: "Conferir na consulta pública do CRECI regional.",
    };
  }
}

export function getCreciVerifier(): CreciVerifier {
  switch (process.env.CRECI_VERIFIER ?? "manual") {
    case "manual":
    default:
      return new ManualCreciVerifier();
  }
}
