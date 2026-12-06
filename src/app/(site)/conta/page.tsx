import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, ROLE_LABEL } from "@/lib/data/auth";

export const metadata: Metadata = { title: "Minha conta", robots: { index: false } };


export default async function AccountPage({ searchParams }: PageProps<"/conta">) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta");
  const { bemvindo } = await searchParams;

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
      <Link href="/investidor" className="mt-3 block rounded-xl border border-line p-5 hover:border-brand-300">
        <span className="font-semibold">Área do investidor</span>
        <span className="mt-1 block text-sm text-muted">Oportunidades e alertas de imóveis abaixo da média do bairro.</span>
      </Link>
      {user.role === "admin" ? (
        <Link href="/admin" className="mt-3 block rounded-xl border border-line p-5 hover:border-brand-300">
          <span className="font-semibold">Administração</span>
          <span className="mt-1 block text-sm text-muted">Métricas, filas de conferência, denúncias, duplicados, usuários e planos.</span>
        </Link>
      ) : (
        <Link href="/feed" className="mt-3 block rounded-xl border border-line p-5 hover:border-brand-300">
          <span className="font-semibold">Vídeos dos imóveis</span>
          <span className="mt-1 block text-sm text-muted">Tours curtos em vídeo, um por tela: role para ver o próximo.</span>
        </Link>
      )}
      <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/favoritos" className="font-semibold text-brand-700 underline">Ver meus favoritos</Link>
        <Link href="/conta/alertas" className="font-semibold text-brand-700 underline">Buscas salvas</Link>
        <Link href="/conta/visitas" className="font-semibold text-brand-700 underline">Minhas visitas</Link>
        <Link href="/conta/senha" className="font-semibold text-brand-700 underline">Trocar senha</Link>
        <Link href="/conta/privacidade" className="font-semibold text-brand-700 underline">Privacidade e dados</Link>
      </div>
    </div>
  );
}
