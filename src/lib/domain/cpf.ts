/** Só os dígitos do CPF */
export function normalizeCpf(value: string): string {
  return value.replace(/\D/g, "");
}

/** Confere os dois dígitos verificadores do CPF */
export function isValidCpf(value: string): boolean {
  const cpf = normalizeCpf(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

export function maskCpf(value: string): string {
  const d = normalizeCpf(value);
  return d.length === 11 ? `***.${d.slice(3, 6)}.***-**` : "";
}

/** Confere os dígitos verificadores do CNPJ (14 dígitos) */
export function isValidCnpj(value: string): boolean {
  const cnpj = normalizeCpf(value);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digit = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(cnpj[i]) * w, 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return digit(12) === Number(cnpj[12]) && digit(13) === Number(cnpj[13]);
}

/** CPF (pessoa física) ou CNPJ (empresa) */
export function isValidCpfCnpj(value: string): boolean {
  const d = normalizeCpf(value);
  return d.length === 11 ? isValidCpf(d) : isValidCnpj(d);
}
