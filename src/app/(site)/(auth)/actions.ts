"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SITE } from "@/config/site";

export type FormState = { error?: string; message?: string; fields?: Record<string, string> };

/** Só aceita caminhos internos para evitar redirecionamento para outro site */
function safeNext(value: FormDataEntryValue | null): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") ? v : "/conta";
}

const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido"),
  password: z.string().min(1, "Informe a senha"),
});

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields: { email: String(formData.get("email") ?? "") } };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "E-mail ou senha incorretos.", fields: { email: parsed.data.email } };

  redirect(safeNext(formData.get("voltar")));
}

const ROLES = { comprador: "buyer", corretor: "broker", proprietario: "owner", investidor: "investor" } as const;

const signUpSchema = z.object({
  fullName: z.string().trim().min(3, "Informe seu nome completo").max(100),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido"),
  password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres").max(72),
  perfil: z.enum(["comprador", "corretor", "proprietario", "investidor"]),
  terms: z.literal("on", { message: "É preciso aceitar os termos de uso e a política de privacidade" }),
});

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const raw = {
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    perfil: formData.get("perfil"),
    terms: formData.get("terms"),
  };
  const fields = { fullName: String(raw.fullName ?? ""), email: String(raw.email ?? ""), perfil: String(raw.perfil ?? "comprador") };
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };

  const supabase = await createClient();
  const origin = SITE.url;
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName, role: ROLES[parsed.data.perfil] },
      emailRedirectTo: `${origin}/auth/confirmar`,
    },
  });
  if (error) {
    const msg = /registered|already/i.test(error.message) ? "Já existe uma conta com este e-mail." : "Não foi possível criar a conta agora. Tente de novo.";
    return { error: msg, fields };
  }

  // Registra o aceite dos termos (LGPD). O texto completo será versionado na Fase 6.
  if (data.user) {
    await createAdminClient().from("consents").insert({
      profile_id: data.user.id,
      purpose: "terms_and_privacy",
      text_version: "rascunho-2026-12",
      text_snapshot: "Li e aceito os Termos de uso e a Política de privacidade.",
    });
  }

  if (!data.session) {
    return { message: "Conta criada. Enviamos um link de confirmação para o seu e-mail." };
  }
  redirect(parsed.data.perfil === "corretor" || parsed.data.perfil === "proprietario" ? `/painel/cadastro?tipo=${parsed.data.perfil}` : "/conta?bemvindo=1");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
