import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Esqueci minha senha", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-semibold">Esqueci minha senha</h1>
      <p className="mt-1 text-muted">Informe o e-mail da conta. Enviamos um link para você criar uma senha nova.</p>
      <div className="mt-6">
        <ForgotPasswordForm />
      </div>
    </div>
  );
}
