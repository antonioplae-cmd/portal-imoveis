import "server-only";
import { notFound } from "next/navigation";
import { getCurrentUser } from "./auth";

/** Páginas e ações de administração: só perfil admin. Para os demais, a página "não existe". */
export async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") notFound();
  return user;
}

/** Nome de exibição dos anunciantes (corretor ou proprietário), para as filas da equipe */
export async function advertiserNames(ids: string[]): Promise<Map<string, string>> {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const db = createAdminClient();
  const [{ data: brokers }, { data: owners }] = await Promise.all([
    db.from("brokers").select("profile_id, display_name").in("profile_id", unique),
    db.from("owners").select("profile_id, display_name").in("profile_id", unique),
  ]);
  return new Map([...(owners ?? []), ...(brokers ?? [])].map((r) => [r.profile_id, r.display_name]));
}
