import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { NewPasswordForm } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Senha nova", robots: { index: false } };

/** Trocar a senha: pelo link de "Esqueci minha senha" (que já abre a sessão) ou logado, pela conta */
export default async function NewPasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta/senha");
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-semibold">Senha nova</h1>
      <p className="mt-1 text-muted">Crie uma senha nova para entrar na sua conta.</p>
      <div className="mt-6">
        <NewPasswordForm />
      </div>
    </div>
  );
}
