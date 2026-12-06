import type { Metadata } from "next";
import { SignInForm } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Entrar" };

export default async function SignInPage({ searchParams }: PageProps<"/entrar">) {
  const { voltar, erro } = await searchParams;
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-semibold">Entrar</h1>
      <p className="mt-1 text-muted">Acesse seus favoritos, alertas e anúncios.</p>
      {erro === "link" && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          O link expirou ou já foi usado. Entre com a sua senha ou peça um link novo em &quot;Esqueci minha senha&quot;.
        </p>
      )}
      <div className="mt-6">
        <SignInForm next={typeof voltar === "string" ? voltar : undefined} />
      </div>
    </div>
  );
}
