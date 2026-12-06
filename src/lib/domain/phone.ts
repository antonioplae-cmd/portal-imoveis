/**
 * Telefone brasileiro em E.164 (+55DDNNNNNNNNN). Aceita com ou sem +55, máscara e espaços.
 * Devolve null se não for um número brasileiro plausível.
 */
export function normalizeBrPhone(value: string): string | null {
  let d = value.replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || ddd > 99 || d[0] === "0") return null;
  if (d.length === 11 && d[2] !== "9") return null; // celular tem 9 dígitos começando com 9
  if (d.length === 10 && !/[2-5]/.test(d[2])) return null; // fixo começa com 2 a 5
  return `+55${d}`;
}

export function isMobile(e164: string): boolean {
  return e164.length === 14;
}

/** +5511987654321 → (11) 98765-4321 */
export function formatPhone(e164: string): string {
  const d = e164.replace(/^\+55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return e164;
}

/** Link do WhatsApp com mensagem pronta */
export function whatsappUrl(e164: string, message: string): string {
  return `https://wa.me/${e164.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

/** Telefone com o fim escondido, para mostrar antes do clique: (11) 98•••-•••• */
export function maskPhone(e164: string): string {
  const d = e164.replace(/^\+55/, "");
  return `(${d.slice(0, 2)}) ${d.slice(2, 4)}•••-••••`;
}
