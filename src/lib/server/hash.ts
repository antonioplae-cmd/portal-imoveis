import "server-only";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { supabaseSecretKey } from "@/lib/supabase/env";

/**
 * Segredo para hashes (CPF, IP, códigos). Usa HASH_SECRET; se não existir, deriva
 * da chave secreta do Supabase, que também só existe no servidor.
 */
function secret(): string {
  const explicit = process.env.HASH_SECRET;
  if (explicit) return explicit;
  const key = supabaseSecretKey();
  if (!key) throw new Error("HASH_SECRET ou SUPABASE_SECRET_KEY precisa estar definido");
  return createHash("sha256").update(`hash-secret:${key}`).digest("hex");
}

export function hmac(value: string, scope: string): string {
  return createHmac("sha256", secret()).update(`${scope}:${value}`).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function randomCode(length = 6): string {
  return Array.from({ length }, () => randomInt(0, 10)).join("");
}

export const hashCpf = (cpfDigits: string) => hmac(cpfDigits, "cpf");
export const hashIp = (ip: string) => hmac(ip, "ip").slice(0, 32);

/** Valor assinado (para cookies): "valor.assinatura" */
export function sign(value: string, scope: string): string {
  return `${value}.${hmac(value, scope).slice(0, 32)}`;
}
export function unsign(signed: string | undefined, scope: string): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i < 1) return null;
  const value = signed.slice(0, i);
  return safeEqual(signed.slice(i + 1), hmac(value, scope).slice(0, 32)) ? value : null;
}
