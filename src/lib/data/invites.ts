import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { hmac } from "@/lib/server/hash";

/** Dados do convite para mostrar antes de aceitar (o link traz o token; o banco guarda só o hash) */
export async function inviteByToken(token: string) {
  const { data } = await createAdminClient()
    .from("agency_invites")
    .select("email, expires_at, accepted_at, revoked_at, agencies(name)")
    .eq("token_hash", hmac(token, "agency-invite"))
    .maybeSingle();
  if (!data) return null;
  return {
    email: data.email as string,
    agency: (data.agencies as unknown as { name: string } | null)?.name ?? "",
    valid: !data.accepted_at && !data.revoked_at && new Date(data.expires_at) > new Date(),
  };
}
