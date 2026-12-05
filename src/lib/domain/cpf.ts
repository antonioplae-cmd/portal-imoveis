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
