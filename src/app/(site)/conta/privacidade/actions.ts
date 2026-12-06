"use server";

import { redirect } from "next/navigation";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/data/auth";
import { createClient } from "@/lib/supabase/server";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { ACCOUNT_ERRORS, deleteAccount } from "@/lib/server/account";
import { emailOf } from "@/lib/server/users";
import { withinRateLimit } from "@/lib/server/rate-limit";

export type DeleteState = { error?: string };

/** Excluir a própria conta: pede a senha e a palavra EXCLUIR, para não acontecer sem querer */
export async function deleteMyAccount(_: DeleteState, formData: FormData): Promise<DeleteState> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta/privacidade");
  if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== "EXCLUIR") return { error: "Digite EXCLUIR para confirmar." };
  if (!(await withinRateLimit(`delete-account:${user.id}`, 3600, 5))) return { error: "Muitas tentativas. Tente de novo em 1 hora." };

  // Confere a senha num cliente separado, sem mexer na sessão atual
  const email = await emailOf(user.id);
  const password = String(formData.get("password") ?? "");
  const check = createPlainClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: signed, error: signError } = await check.auth.signInWithPassword({ email: email ?? "", password });
  if (signError || signed.user?.id !== user.id) return { error: "Senha incorreta." };
  await check.auth.signOut().catch(() => {});

  const result = await deleteAccount(user.id, "self");
  if (!result.ok) return { error: ACCOUNT_ERRORS[result.code] ?? "Não foi possível excluir a conta agora." };
  await (await createClient()).auth.signOut().catch(() => {});
  redirect("/?conta=excluida");
}
