import type { Metadata } from "next";
import Link from "next/link";
import { requireAdvertiser } from "@/lib/data/advertiser";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/format";
import { removeMember, revokeInvite, setLeadDistribution } from "./actions";
import { InviteForm } from "@/components/advertiser/TeamForms";
import { secondaryButton } from "@/components/forms/ui";

export const metadata: Metadata = { title: "Equipe", robots: { index: false } };

const CRECI_LABEL = { pending: "CRECI em análise", approved: "CRECI verificado", rejected: "CRECI não aprovado" } as const;

export default async function TeamPage({ searchParams }: PageProps<"/painel/equipe">) {
  const adv = await requireAdvertiser();
  const { convite } = await searchParams;
  const agencyId = adv.broker?.agency_id;
  if (!agencyId) {
    return (
      <div className="max-w-2xl space-y-4">
        <h1 className="text-2xl font-semibold">Equipe</h1>
        <p className="text-muted">Com o plano Imobiliária, você reúne até 10 corretores, divide os destaques da semana e pode distribuir os contatos em rodízio.</p>
        <Link href="/assinar/imobiliaria" className="font-semibold text-brand-700 underline">Conhecer o plano Imobiliária</Link>
      </div>
    );
  }

  const db = createAdminClient();
  const [{ data: agency }, { data: members }, { data: seats }] = await Promise.all([
    db.from("agencies").select("id, name, owner_profile_id, lead_distribution").eq("id", agencyId).single(),
    db.from("brokers").select("profile_id, display_name, creci, creci_uf, creci_status").eq("agency_id", agencyId).order("display_name"),
    db.rpc("agency_seats", { p_agency: agencyId }),
  ]);
  if (!agency) return null;
  const isOwner = agency.owner_profile_id === adv.user.id;
  const { data: invites } = isOwner
    ? await db.from("agency_invites").select("id, email, created_at, expires_at").eq("agency_id", agencyId).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false })
    : { data: [] };
  const used = (members?.length ?? 0) + (invites?.length ?? 0);

  return (
    <div className="max-w-3xl space-y-8">
      {convite === "aceito" && <p role="status" className="rounded-lg bg-brand-50 px-4 py-3 text-brand-900">Pronto: você agora faz parte da equipe.</p>}
      <div>
        <h1 className="text-2xl font-semibold">Equipe · {agency.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {seats === null
            ? "A imobiliária está sem plano ativo. Os corretores usam o próprio plano (ou o Grátis)."
            : `${members?.length ?? 0} de ${seats} corretores${invites?.length ? `, ${invites.length} convite(s) em aberto` : ""}. Os destaques da semana são divididos pela equipe.`}
        </p>
      </div>

      <section aria-labelledby="membros">
        <h2 id="membros" className="text-lg font-semibold">Corretores</h2>
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {(members ?? []).map((m) => (
            <li key={m.profile_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{m.display_name}{m.profile_id === agency.owner_profile_id && <span className="ml-2 text-xs text-muted">(responsável)</span>}</p>
                <p className="text-xs text-muted">CRECI {m.creci}-{m.creci_uf} · {CRECI_LABEL[m.creci_status as keyof typeof CRECI_LABEL]}</p>
              </div>
              {(isOwner ? m.profile_id !== agency.owner_profile_id : m.profile_id === adv.user.id) && (
                <form action={removeMember}>
                  <input type="hidden" name="profileId" value={m.profile_id} />
                  <button type="submit" className={secondaryButton}>{isOwner ? "Remover" : "Sair da equipe"}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isOwner && (
        <>
          <section aria-labelledby="convidar" className="space-y-3">
            <h2 id="convidar" className="text-lg font-semibold">Convidar corretor</h2>
            <p className="text-sm text-muted">O corretor recebe um link por e-mail e aceita entrando com esse e-mail. Ele precisa ter o cadastro de corretor (o CRECI é verificado normalmente).</p>
            <InviteForm disabled={seats === null || used >= (seats as number)} />
            {!!invites?.length && (
              <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <span>{i.email} <span className="text-xs text-muted">· vale até {formatDate(i.expires_at)}</span></span>
                    <form action={revokeInvite}>
                      <input type="hidden" name="inviteId" value={i.id} />
                      <button type="submit" className="text-sm font-semibold text-brand-700 underline">Cancelar convite</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="distribuicao">
            <h2 id="distribuicao" className="text-lg font-semibold">Distribuição dos contatos</h2>
            <form action={setLeadDistribution} className="mt-3 space-y-2">
              <label className="flex gap-2 text-sm">
                <input type="radio" name="mode" value="listing_owner" defaultChecked={agency.lead_distribution === "listing_owner"} />
                <span><strong>Corretor do anúncio:</strong> cada contato vai para quem cadastrou o imóvel.</span>
              </label>
              <label className="flex gap-2 text-sm">
                <input type="radio" name="mode" value="round_robin" defaultChecked={agency.lead_distribution === "round_robin"} />
                <span><strong>Rodízio:</strong> os contatos são divididos entre os corretores com CRECI verificado, um de cada vez. Quem já atendeu o comprador nos últimos 30 dias continua com ele.</span>
              </label>
              <button type="submit" className={secondaryButton}>Salvar</button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
