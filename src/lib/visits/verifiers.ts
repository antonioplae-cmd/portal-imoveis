import "server-only";
import { SITE } from "@/config/site";
import { normalizeCpf } from "@/lib/domain/cpf";

/**
 * Conferência do visitante.
 *
 * Identidade: confere se o CPF existe, se o nome e a data de nascimento batem e se
 * a selfie é da pessoa do documento. Em produção isso é feito por um serviço de
 * biometria contratado (por exemplo o Datavalid, do Serpro, que compara com as bases
 * do governo). Enquanto nenhum estiver ligado, a equipe confere em /admin/visitantes.
 *
 * Antecedentes: não existe consulta pública que o site possa fazer sozinho. O portal
 * envia nome, CPF, data de nascimento e nome da mãe a um provedor contratado, com o
 * consentimento da pessoa, e guarda só o resultado. Sem provedor, a opção fica desligada
 * em produção. Na versão de teste os dois são simulados.
 */

export type IdentityInput = { fullName: string; cpf: string; birthDate: string; documentPath: string; selfiePath: string };
export type IdentityResult = { status: "approved" | "pending" | "rejected"; source: string; reason?: string };

export interface IdentityVerifier {
  readonly id: string;
  check(input: IdentityInput): Promise<IdentityResult>;
}

/** Versão de teste: aprova na hora (CPF e arquivos já foram conferidos antes) */
class SimulatedIdentityVerifier implements IdentityVerifier {
  readonly id = "simulado";
  async check(): Promise<IdentityResult> {
    return { status: "approved", source: this.id };
  }
}

/** Sem serviço contratado: vai para a fila da equipe */
class ManualIdentityVerifier implements IdentityVerifier {
  readonly id = "manual";
  async check(): Promise<IdentityResult> {
    return { status: "pending", source: this.id };
  }
}

export function getIdentityVerifier(): IdentityVerifier {
  const chosen = process.env.IDENTITY_VERIFIER;
  if (chosen === "manual") return new ManualIdentityVerifier();
  if ((chosen === "simulado" || !chosen) && SITE.isPreview) return new SimulatedIdentityVerifier();
  return new ManualIdentityVerifier();
}

export type BackgroundInput = { fullName: string; cpf: string; birthDate: string; motherName: string };
export type BackgroundResult = {
  /** clear = nada consta; review = há registro, a equipe analisa; error = tente de novo */
  status: "clear" | "review" | "error";
  provider: string;
  reference?: string;
  /** Resumo para a equipe (nunca vai para o anunciante) */
  findings?: { kind: string; detail: string }[];
};

export interface BackgroundChecker {
  readonly id: string;
  check(input: BackgroundInput): Promise<BackgroundResult>;
}

/**
 * Versão de teste: "nada consta" para qualquer CPF, menos os que começam com 000,
 * que simulam um registro encontrado (vai para a análise da equipe).
 */
class SimulatedBackgroundChecker implements BackgroundChecker {
  readonly id = "simulado";
  async check(input: BackgroundInput): Promise<BackgroundResult> {
    const reference = `sim-${Date.now().toString(36)}`;
    if (normalizeCpf(input.cpf).startsWith("000")) {
      return { status: "review", provider: this.id, reference, findings: [{ kind: "registro", detail: "Registro encontrado (simulação da versão de teste)" }] };
    }
    return { status: "clear", provider: this.id, reference };
  }
}

/** null = não há provedor ligado (a exigência de antecedentes fica indisponível) */
export function getBackgroundChecker(): BackgroundChecker | null {
  const chosen = process.env.BACKGROUND_CHECKER;
  if ((chosen === "simulado" || !chosen) && SITE.isPreview) return new SimulatedBackgroundChecker();
  return null;
}

export function backgroundAvailable(): boolean {
  return getBackgroundChecker() !== null;
}
