import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** O arquivo enviado pelo navegador existe mesmo no bucket privado de documentos? */
export async function verificationDocExists(path: string): Promise<boolean> {
  const i = path.lastIndexOf("/");
  if (i < 1) return false;
  const { data } = await createAdminClient().storage.from("verification-docs").list(path.slice(0, i), { search: path.slice(i + 1) });
  return !!data?.some((o) => o.name === path.slice(i + 1));
}

/** Link temporário para um documento privado (só no servidor, depois de conferir a permissão) */
export async function signedDocUrl(path: string | null | undefined, seconds = 3600): Promise<string | null> {
  if (!path) return null;
  const { data } = await createAdminClient().storage.from("verification-docs").createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}
