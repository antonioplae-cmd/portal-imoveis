import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** E-mail de login de um perfil (só no servidor, para avisos) */
export async function emailOf(profileId: string): Promise<string | null> {
  const { data } = await createAdminClient().auth.admin.getUserById(profileId);
  return data.user?.email ?? null;
}
