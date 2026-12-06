import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { inviteByToken } from "@/lib/data/invites";
import { acceptInvite } from "@/app/(site)/painel/equipe/actions";
import { primaryButton } from "@/components/forms/ui";

export const metadata: Metadata = { title: "Convite para equipe", robots: { index: false } };

const ERRORS: Record<string, string> = {
  invalid_invite: "Este convite não vale mais. Peça um novo ao responsável pela imobiliária.",
  wrong_account: "O convite foi enviado para outro e-mail. Entre com a conta desse e-mail.",
  not_broker: "Para entrar na equipe, faça antes o cadastro de corretor com CRECI.",
  already_in_agency: "Você já faz parte de outra imobiliária. Saia dela no painel antes de aceitar.",
  agency_without_plan: "A imobiliária está sem plano ativo no momento.",
  no_seats: "A equipe já está completa.",
};

export default async function InvitePage({ params, searchParams }: PageProps<"/convite/[token]">) {
  const { token } = await params;
  const { erro } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=/convite/${encodeURIComponent(token)}`);
  const invite = await inviteByToken(token);
  const error = typeof erro === "string" ? erro : !invite || !invite.valid ? "invalid_invite" : null;

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-12">
      <h1 className="text-2xl font-semibold">Convite para equipe</h1>
      {error ? (
        <>
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-red-800">{ERRORS[error] ?? "Não foi possível aceitar o convite."}</p>
          {error === "not_broker" && <Link href="/painel/cadastro?tipo=corretor" className={`${primaryButton} mt-6`}>Fazer o cadastro de corretor</Link>}
        </>
      ) : (
        <form action={acceptInvite} className="mt-4 space-y-4">
          <input type="hidden" name="token" value={token} />
          <p>Você foi convidado(a) para a equipe da <strong>{invite!.agency}</strong>.</p>
          <p className="text-sm text-muted">Seus anúncios passam a usar o plano da imobiliária. Se você tiver um plano próprio pago, ele continua valendo até ser cancelado.</p>
          <button type="submit" className={primaryButton}>Aceitar convite</button>
        </form>
      )}
    </div>
  );
}
