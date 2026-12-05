import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, supabaseSecretKey } from "./env";

/**
 * Cliente com a chave secreta: IGNORA o RLS.
 * Use só no servidor, depois de conferir quem é o usuário e o que ele pode fazer
 * (webhooks, jobs, painel de admin).
 */
export function createAdminClient() {
  const key = supabaseSecretKey();
  if (!key) throw new Error("SUPABASE_SECRET_KEY não definida");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
