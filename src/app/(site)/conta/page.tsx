import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, ROLE_LABEL } from "@/lib/data/auth";

export const metadata: Metadata = { title: "Minha conta", robots: { index: false } };

const NEXT_STEPS: Record<string, { text: string; phase: string }> = {
  broker: { text: "Selo de preço comparado com o bairro e feed de vídeos", phase: "Fases 4 e 5" },
  agency_admin: { text: "Selo de preço comparado com o bairro e feed de vídeos", phase: "Fases 4 e 5" },
  owner: { text: "Selo de preço comparado com o bairro", phase: "Fase 4" },
  investor: { text: "Oportunidades abaixo da média e alertas", phase: "Fase 4" },
  admin: { text: "Métricas, denúncias, duplicados e leads contestados", phase: "Fase 5" },
  buyer: { text: "Buscas salvas e alertas por e-mail", phase: "Fase 4" },
};

export default async function AccountPage({ searchParams }: PageProps<"/conta">) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta");
  const { bemvindo } = await searchParams;
  const next = NEXT_STEPS[user.role];

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      {bemvindo && (
        <p role="status" className="mb-6 rounded-lg bg-brand-50 px-4 py-3 text-brand-900">Conta criada. Bem-vindo(a)!</p>
      )}
      <h1 className="text-2xl font-semibold">Minha conta</h1>
      <dl className="mt-6 divide-y divide-line rounded-xl border border-line">
        <div className="flex justify-between gap-4 p-4"><dt className="text-muted">Nome</dt><dd className="font-medium">{user.fullName ?? "-"}</dd></div>
        <div className="flex justify-between gap-4 p-4"><dt className="text-muted">E-mail</dt><dd className="font-medium">{user.email}</dd></div>
        <div className="flex justify-between gap-4 p-4"><dt className="text-muted">Perfil</dt><dd className="font-medium">{ROLE_LABEL[user.role]}</dd></div>
      </dl>
      {["broker", "owner", "agency_admin"].includes(user.role) && (
        <Link href="/painel" className="mt-6 block rounded-xl border border-brand-300 bg-brand-50 p-5 font-semibold text-brand-900 hover:border-brand-500">
          Ir para o painel do anunciante →
        </Link>
      )}
      {user.role === "admin" && (
        <Link href="/admin" className="mt-6 block rounded-xl border border-brand-300 bg-brand-50 p-5 font-semibold text-brand-900 hover:border-brand-500">
          Ir para a administração →
        </Link>
      )}
      <Link href="/investidor/assinatura" className="mt-3 block rounded-xl border border-line p-5 hover:border-brand-300">
        <span className="font-semibold">Assinatura de investidor</span>
        <span className="mt-1 block text-sm text-muted">Alertas de imóveis abaixo da média do bairro.</span>
      </Link>
      <div className="mt-6 rounded-xl bg-surface p-5">
        <p className="font-semibold">Em construção para o seu perfil</p>
        <p className="mt-1 text-sm text-muted">{next.text} ({next.phase}).</p>
      </div>
      <Link href="/favoritos" className="mt-6 inline-block font-semibold text-brand-700 underline">Ver meus favoritos</Link>
    </div>
  );
}
