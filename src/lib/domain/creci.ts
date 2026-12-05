export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;
export type Uf = (typeof UFS)[number];

export function isUf(value: string): value is Uf {
  return (UFS as readonly string[]).includes(value);
}

/**
 * Número do CRECI de pessoa física. Aceita "123456", "123.456", "123456-F", "CRECI 123456F".
 * Devolve só os dígitos, sem zeros à esquerda, ou null se o formato não servir.
 * Inscrição de pessoa jurídica (sufixo J) é da imobiliária, não do corretor.
 */
export function normalizeCreci(value: string): string | null {
  const v = value.toUpperCase().replace(/CRECI/g, "").replace(/[\s.\/]/g, "");
  const m = v.match(/^(\d{1,7})(?:-?F)?$/);
  if (!m) return null;
  const digits = m[1].replace(/^0+/, "");
  return digits.length >= 2 ? digits : null;
}

/** Normaliza nomes para comparar o nome do cadastro com o do conselho */
export function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["dos", "das", "de", "da", "do"].includes(w))
    .join(" ");
}

/** Os nomes batem se primeiro e último nome coincidirem */
export function namesMatch(a: string, b: string): boolean {
  const x = normalizeName(a).split(" ");
  const y = normalizeName(b).split(" ");
  if (!x[0] || !y[0]) return false;
  return x[0] === y[0] && x.at(-1) === y.at(-1);
}
