"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SITE } from "@/config/site";
import { AUTH_RULES } from "@/config/rules";
import { LEGAL } from "@/config/legal";
import { rateLimitCount, withinRateLimit } from "@/lib/server/rate-limit";
import { requestIpHash } from "@/lib/server/request";
import { hmac } from "@/lib/server/hash";

/**
 * Na versão de teste a conta é confirmada na hora, sem e-mail: o envio padrão do Supabase
 * só entrega para a equipe do projeto. Em produção (com e-mail próprio configurado no
 * Supabase), a confirmação por e-mail volta a valer. AUTH_AUTO_CONFIRM=1 ou 0 força o comportamento.
 */
function autoConfirm(): boolean {
  if (process.env.AUTH_AUTO_CONFIRM === "1") return true;
  if (process.env.AUTH_AUTO_CONFIRM === "0") return false;
  return SITE.isPreview;
}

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

  const emailKey = `login-fail:${hmac(parsed.data.email, "email").slice(0, 32)}`;
  const tooMany = { error: "Muitas tentativas em pouco tempo. Espere alguns minutos ou use \"Esqueci minha senha\".", fields: { email: parsed.data.email } };
  if (!(await withinRateLimit(`login:ip:${await requestIpHash()}`, 600, AUTH_RULES.maxLoginsPerIp))) return tooMany;
  if ((await rateLimitCount(emailKey, 900)) >= AUTH_RULES.maxFailuresPerEmail) return tooMany;

  const supabase = await createClient();
  let { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error?.code === "email_not_confirmed") {
    if (autoConfirm()) {
      // Conta criada antes da correção, presa esperando um e-mail que não chegou
      const admin = createAdminClient();
      const { data: id } = await admin.rpc("auth_user_id_by_email", { p_email: parsed.data.email });
      if (typeof id === "string") {
        await admin.auth.admin.updateUserById(id, { email_confirm: true });
        ({ error } = await supabase.auth.signInWithPassword(parsed.data));
      }
    } else {
      return { error: "Confirme o seu e-mail pelo link que enviamos antes de entrar.", fields: { email: parsed.data.email } };
    }
  }
  if (error?.code === "user_banned") {
    return { error: "Esta conta está suspensa. Fale com a equipe pelo e-mail de contato do site.", fields: { email: parsed.data.email } };
  }
  if (error) {
    if (error.code === "invalid_credentials") await withinRateLimit(emailKey, 900, AUTH_RULES.maxFailuresPerEmail);
    else console.error("[entrar]", error.code, error.message);
    return { error: "E-mail ou senha incorretos.", fields: { email: parsed.data.email } };
  }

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
  if (!(await withinRateLimit(`signup:ip:${await requestIpHash()}`, 3600, AUTH_RULES.maxSignupsPerIp))) {
    return { error: "Muitos cadastros feitos desta conexão. Tente de novo mais tarde.", fields };
  }

  const supabase = await createClient();
  const metadata = { full_name: parsed.data.fullName, role: ROLES[parsed.data.perfil] };
  const next = parsed.data.perfil === "corretor" || parsed.data.perfil === "proprietario" ? `/painel/cadastro?tipo=${parsed.data.perfil}` : "/conta?bemvindo=1";

  if (autoConfirm()) {
    const admin = createAdminClient();
    const { data: created, error } = await admin.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: metadata,
    });
    if (error) {
      if (error.code === "email_exists" || /registered|already/i.test(error.message)) {
        return { error: "Já existe uma conta com este e-mail. Use Entrar.", fields };
      }
      console.error("[cadastro]", error.code, error.message);
      return { error: "Não foi possível criar a conta agora. Tente de novo.", fields };
    }
    await recordTermsConsent(created.user.id);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
    if (signInError) {
      console.error("[cadastro] login após criar a conta", signInError.code, signInError.message);
      return { message: "Conta criada. Agora é só entrar com o seu e-mail e senha." };
    }
    redirect(next);
  }

  const origin = SITE.url;
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: metadata,
      emailRedirectTo: `${origin}/auth/confirmar`,
    },
  });
  if (error) {
    if (/registered|already/i.test(error.message)) return { error: "Já existe uma conta com este e-mail.", fields };
    console.error("[cadastro]", error.code, error.message);
    const msg = error.code === "over_email_send_rate_limit"
      ? "Muitos cadastros em pouco tempo. Tente de novo em alguns minutos."
      : "Não foi possível criar a conta agora. Tente de novo.";
    return { error: msg, fields };
  }
  if (data.user) await recordTermsConsent(data.user.id);

  if (!data.session) {
    return { message: "Conta criada. Enviamos um link de confirmação para o seu e-mail." };
  }
  redirect(next);
}

/** Registra o aceite dos termos (LGPD), com a versão do texto (src/config/legal.ts) */
async function recordTermsConsent(profileId: string) {
  await createAdminClient().from("consents").insert({
    profile_id: profileId,
    purpose: "terms_and_privacy",
    text_version: LEGAL.version,
    text_snapshot: "Li e aceito os Termos de uso e a Política de privacidade.",
  });
}

// ---------------------------------------------------------------------
// Esqueci minha senha: o Supabase manda um link que passa por /auth/confirmar
// e abre /conta/senha já com a sessão. A resposta é sempre a mesma, exista a conta ou não.
// ---------------------------------------------------------------------
export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.string().trim().toLowerCase().email("Informe um e-mail válido").safeParse(formData.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields: { email: String(formData.get("email") ?? "") } };
  const email = parsed.data;
  const done = { message: "Se houver uma conta com este e-mail, enviamos um link para criar uma senha nova. Ele vale por 1 hora." };
  const okIp = await withinRateLimit(`reset:ip:${await requestIpHash()}`, 3600, AUTH_RULES.maxResetsPerIp);
  const okEmail = await withinRateLimit(`reset:${hmac(email, "email").slice(0, 32)}`, 3600, AUTH_RULES.maxResetsPerEmail);
  if (!okIp) return { error: "Muitos pedidos desta conexão. Tente de novo mais tarde.", fields: { email } };
  if (!okEmail) return done;
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${SITE.url}/auth/confirmar?next=/conta/senha` });
  if (error && error.code !== "user_not_found") console.error("[nova senha]", error.code, error.message);
  return done;
}

const newPasswordSchema = z
  .object({
    password: z.string().min(AUTH_RULES.minPasswordLength, `A senha precisa ter pelo menos ${AUTH_RULES.minPasswordLength} caracteres`).max(72),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: "As duas senhas não são iguais" });

export async function updatePassword(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "O link expirou. Peça um novo em \"Esqueci minha senha\"." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { error: "Use uma senha diferente da atual." };
    if (error.code === "weak_password") return { error: "Senha fraca. Use letras e números, com pelo menos 8 caracteres." };
    console.error("[nova senha]", error.code, error.message);
    return { error: "Não foi possível trocar a senha agora. Tente de novo." };
  }
  return { message: "Senha alterada." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
