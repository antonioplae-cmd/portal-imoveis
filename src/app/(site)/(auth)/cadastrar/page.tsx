import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/auth/AuthForms";
import { getCurrentUser } from "@/lib/data/auth";

export const metadata: Metadata = { title: "Criar conta" };

const VALID = ["comprador", "corretor", "proprietario", "investidor"];

export default async function SignUpPage({ searchParams }: PageProps<"/cadastrar">) {
  const { perfil } = await searchParams;
  const initial = typeof perfil === "string" && VALID.includes(perfil) ? perfil : "comprador";
  // Já logado: quem quer anunciar vai direto para o cadastro de anunciante
  if (await getCurrentUser()) {
    redirect(initial === "corretor" || initial === "proprietario" ? `/painel/cadastro?tipo=${initial}` : "/conta");
  }
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Criar conta</h1>
      <p className="mt-1 text-muted">Leva menos de um minuto.</p>
      <div className="mt-6">
        <SignUpForm initialProfile={initial} />
      </div>
    </div>
  );
}
