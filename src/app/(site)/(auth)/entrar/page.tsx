import type { Metadata } from "next";
import { SignInForm } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Entrar" };

export default async function SignInPage({ searchParams }: PageProps<"/entrar">) {
  const { voltar } = await searchParams;
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-semibold">Entrar</h1>
      <p className="mt-1 text-muted">Acesse seus favoritos, alertas e anúncios.</p>
      <div className="mt-6">
        <SignInForm next={typeof voltar === "string" ? voltar : undefined} />
      </div>
    </div>
  );
}
