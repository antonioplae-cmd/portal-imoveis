import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Procura anúncios parecidos (endereço + área + quartos, ou fotos quase iguais) e cria
 * suspeitas para a equipe em /admin/duplicados. Nunca pausa nada sozinho.
 * Falha aqui não pode atrapalhar a publicação.
 */
export async function flagDuplicates(listingId: string): Promise<number> {
  const { data, error } = await createAdminClient().rpc("detect_duplicates", { p_listing: listingId });
  if (error) {
    console.error("[duplicados]", error.message);
    return 0;
  }
  return typeof data === "number" ? data : 0;
}
