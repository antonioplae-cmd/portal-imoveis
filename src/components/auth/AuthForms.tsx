"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { requestPasswordReset, signIn, signUp, updatePassword, type FormState } from "@/app/(site)/(auth)/actions";

const input =
  "mt-1 block w-full rounded-lg border border-line px-3 py-2.5 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200";

function Alert({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  if (state.message) return <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">{state.message}</p>;
  return null;
}

export function SignInForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <input type="hidden" name="voltar" value={next ?? "/conta"} />
      <label className="block text-sm font-medium">
        E-mail
        <input className={input} type="email" name="email" autoComplete="email" required defaultValue={state.fields?.email} />
      </label>
      <label className="block text-sm font-medium">
        Senha
        <input className={input} type="password" name="password" autoComplete="current-password" required />
      </label>
      <p className="-mt-2 text-right text-sm">
        <Link href="/entrar/esqueci" className="text-brand-700 underline">Esqueci minha senha</Link>
      </p>
      <button disabled={pending} className="w-full rounded-lg bg-brand-900 px-4 py-3 font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
        {pending ? "Entrando…" : "Entrar"}
      </button>
      <p className="text-center text-sm text-muted">
        Não tem conta? <Link href="/cadastrar" className="font-semibold text-brand-700 underline">Cadastre-se</Link>
      </p>
    </form>
  );
}

const PROFILES = [
  { value: "comprador", title: "Quero comprar ou alugar", hint: "Grátis: favoritos, alertas e contato com anunciantes" },
  { value: "corretor", title: "Sou corretor", hint: "Anuncie com CRECI verificado, sem pagar por lead" },
  { value: "proprietario", title: "Sou proprietário", hint: "Anuncie o seu próprio imóvel direto" },
  { value: "investidor", title: "Sou investidor", hint: "Alertas de imóveis abaixo do preço da região" },
];

export function SignUpForm({ initialProfile }: { initialProfile: string }) {
  const [state, action, pending] = useActionState(signUp, {});
  const [profile, setProfile] = useState(state.fields?.perfil ?? initialProfile);

  return (
    <form action={action} className="space-y-5">
      <Alert state={state} />
      <fieldset>
        <legend className="text-sm font-medium">Como você vai usar o site?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {PROFILES.map((p) => (
            <label
              key={p.value}
              className={`cursor-pointer rounded-lg border p-3 text-sm transition ${profile === p.value ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:border-brand-300"}`}
            >
              <input type="radio" name="perfil" value={p.value} checked={profile === p.value} onChange={() => setProfile(p.value)} className="sr-only" />
              <span className="block font-semibold">{p.title}</span>
              <span className="mt-0.5 block text-muted">{p.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-medium">
        Nome completo
        <input className={input} name="fullName" autoComplete="name" required defaultValue={state.fields?.fullName} />
      </label>
      <label className="block text-sm font-medium">
        E-mail
        <input className={input} type="email" name="email" autoComplete="email" required defaultValue={state.fields?.email} />
      </label>
      <label className="block text-sm font-medium">
        Senha
        <input className={input} type="password" name="password" autoComplete="new-password" minLength={8} required />
        <span className="mt-1 block text-xs text-muted">Pelo menos 8 caracteres.</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="terms" required className="mt-1 h-4 w-4 accent-brand-700" />
        <span>
          Li e aceito os <Link href="/termos" target="_blank" className="underline">Termos de uso</Link> e a{" "}
          <Link href="/privacidade" target="_blank" className="underline">Política de privacidade</Link>.
        </span>
      </label>
      {profile === "corretor" && (
        <p className="rounded-lg bg-surface px-3 py-2 text-sm text-muted">
          Depois do cadastro você informa o seu CRECI. A moderação confere o número antes de os anúncios irem ao ar.
        </p>
      )}
      {profile === "proprietario" && (
        <p className="rounded-lg bg-surface px-3 py-2 text-sm text-muted">
          O plano Proprietário permite 1 anúncio ativo. Pediremos o seu CPF e a confirmação de que o imóvel é seu.
        </p>
      )}
      <button disabled={pending} className="w-full rounded-lg bg-brand-900 px-4 py-3 font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
        {pending ? "Criando conta…" : "Criar conta"}
      </button>
      <p className="text-center text-sm text-muted">
        Já tem conta? <Link href="/entrar" className="font-semibold text-brand-700 underline">Entrar</Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {});
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <label className="block text-sm font-medium">
        E-mail da conta
        <input className={input} type="email" name="email" autoComplete="email" required defaultValue={state.fields?.email} />
      </label>
      <button disabled={pending} className="w-full rounded-lg bg-brand-900 px-4 py-3 font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
        {pending ? "Enviando…" : "Enviar link"}
      </button>
      <p className="text-center text-sm text-muted">
        Lembrou? <Link href="/entrar" className="font-semibold text-brand-700 underline">Entrar</Link>
      </p>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, {});
  if (state.message) {
    return (
      <div className="space-y-4">
        <Alert state={state} />
        <Link href="/conta" className="inline-block rounded-lg bg-brand-900 px-4 py-3 font-semibold text-white">Ir para minha conta</Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <label className="block text-sm font-medium">
        Senha nova
        <input className={input} type="password" name="password" autoComplete="new-password" minLength={8} required />
        <span className="mt-1 block text-xs text-muted">Pelo menos 8 caracteres.</span>
      </label>
      <label className="block text-sm font-medium">
        Repita a senha nova
        <input className={input} type="password" name="confirm" autoComplete="new-password" minLength={8} required />
      </label>
      <button disabled={pending} className="w-full rounded-lg bg-brand-900 px-4 py-3 font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
        {pending ? "Salvando…" : "Salvar senha"}
      </button>
    </form>
  );
}
