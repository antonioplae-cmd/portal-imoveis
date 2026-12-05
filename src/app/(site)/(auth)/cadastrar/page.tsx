import type { Metadata } from "next";
import { SignUpForm } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Criar conta" };

const VALID = ["comprador", "corretor", "proprietario", "investidor"];

export default async function SignUpPage({ searchParams }: PageProps<"/cadastrar">) {
  const { perfil } = await searchParams;
  const initial = typeof perfil === "string" && VALID.includes(perfil) ? perfil : "comprador";
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-2xl font-bold">Criar conta</h1>
      <p className="mt-1 text-muted">Leva menos de um minuto.</p>
      <div className="mt-6">
        <SignUpForm initialProfile={initial} />
      </div>
    </div>
  );
}
