import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** true = pode seguir; false = passou do limite na janela */
export async function withinRateLimit(key: string, windowSeconds: number, max: number): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("hit_rate_limit", {
    p_key: key,
    p_window_seconds: windowSeconds,
    p_max: max,
  });
  if (error) throw error;
  return data === true;
}
