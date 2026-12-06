import { normalizeBrPhone } from "./phone";

export type BrokerContactInput = { whatsapp: boolean; publicEmail: string | null; officePhone: string | null; officeAddress: string | null };

/**
 * Contato público que o corretor escolhe mostrar. O celular é sempre o confirmado por código
 * (troca pelo formulário de celular); aqui ficam WhatsApp, e-mail, fixo e endereço do escritório.
 */
export function parseBrokerContact(input: { whatsapp?: unknown; email?: unknown; officePhone?: unknown; officeAddress?: unknown }):
  | { ok: true; value: BrokerContactInput }
  | { ok: false; error: string } {
  const email = String(input.email ?? "").trim().toLowerCase();
  const rawOffice = String(input.officePhone ?? "").trim();
  const address = String(input.officeAddress ?? "").trim().replace(/\s+/g, " ");
  if (email && (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return { ok: false, error: "E-mail profissional inválido." };
  const officePhone = rawOffice ? normalizeBrPhone(rawOffice) : null;
  if (rawOffice && !officePhone) return { ok: false, error: "Telefone do escritório inválido. Use o formato (11) 3456-7890." };
  if (address.length > 200) return { ok: false, error: "Endereço do escritório: até 200 caracteres." };
  if (/https?:|www\.|@/i.test(address)) return { ok: false, error: "No endereço, coloque só rua, número, bairro e cidade." };
  return { ok: true, value: { whatsapp: input.whatsapp === true || input.whatsapp === "on", publicEmail: email || null, officePhone, officeAddress: address || null } };
}
