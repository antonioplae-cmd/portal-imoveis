import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { createClient } from "@/lib/supabase/server";
import { PhoneVerify } from "@/components/advertiser/PhoneVerify";
import { BackgroundForm, IdentityForm } from "@/components/visits/VerificationForms";
import { backgroundAvailable } from "@/lib/visits/verifiers";
import { IconCheck, IconShield } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Verificação para visitas", robots: { index: false } };

const safeBack = (v: unknown) => (typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v.slice(0, 300) : undefined);

export default async function VerificationPage({ searchParams }: PageProps<"/conta/verificacao">) {
  const user = await getCurrentUser();
  const sp = await searchParams;
  const back = safeBack(sp.voltar);
  if (!user) redirect(`/entrar?voltar=${encodeURIComponent(`/conta/verificacao${back ? `?voltar=${encodeURIComponent(back)}` : ""}`)}`);

  const supabase = await createClient();
  const [{ data: profile }, { data: identity }, { data: checks }] = await Promise.all([
    supabase.from("profiles").select("phone, phone_verified_at").eq("id", user.id).single(),
    supabase.from("visitor_verifications").select("full_name, status, rejection_reason, blocked_at, submitted_at").eq("profile_id", user.id).maybeSingle(),
    supabase.from("background_checks").select("status, requested_at, expires_at").eq("profile_id", user.id).order("requested_at", { ascending: false }).limit(1),
  ]);
  const check = checks?.[0];
  const checkValid = check?.status === "clear" && check.expires_at && new Date(check.expires_at) > new Date();
  const approved = identity?.status === "approved" && !identity.blocked_at;
  const wantsBackground = sp.antecedentes === "1";

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-medium">Verificação para visitas</h1>
      <p className="mt-2 text-muted">
        Para proteger quem abre a porta do imóvel, toda visita agendada pelo portal tem a identidade do visitante confirmada.
        O anunciante vê seu nome e sua selfie, nunca o seu CPF.
      </p>

      {back && approved && (!wantsBackground || checkValid) && (
        <Link href={back} className="mt-6 block rounded-xl border border-brand-300 bg-brand-50 p-4 font-semibold text-brand-900">Tudo certo. Voltar para o agendamento →</Link>
      )}

      <section className="mt-8 rounded-xl border border-line bg-white p-5" aria-labelledby="identidade">
        <h2 id="identidade" className="text-xl font-medium">1. Identidade</h2>
        {identity?.blocked_at ? (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Sua conta não pode agendar visitas. Fale com o suporte.</p>
        ) : approved ? (
          <p className="mt-3 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-brand-900" data-testid="identity-status">
            <IconCheck size={18} /> Identidade confirmada: <strong>{identity.full_name}</strong>
          </p>
        ) : identity?.status === "pending" ? (
          <p className="mt-3 rounded-lg bg-surface px-3 py-2.5 text-sm" data-testid="identity-status">
            Recebemos seus dados em {new Date(identity.submitted_at).toLocaleDateString("pt-BR")}. A conferência leva até 1 dia útil e avisamos por e-mail.
          </p>
        ) : (
          <div className="mt-4 space-y-5">
            {identity?.status === "rejected" && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                Não conseguimos confirmar sua identidade{identity.rejection_reason ? `: ${identity.rejection_reason}` : ""}. Envie de novo.
              </p>
            )}
            <div>
              <p className="mb-2 text-sm font-medium">Celular</p>
              <PhoneVerify verifiedPhone={profile?.phone_verified_at ? profile.phone : null} help="Confirma que a conta é sua. O celular não aparece no pedido de visita." />
            </div>
            <IdentityForm userId={user.id} back={back} defaultName={user.fullName ?? undefined} phoneVerified={!!profile?.phone_verified_at} />
          </div>
        )}
      </section>

      <section className="mt-6 rounded-xl border border-line bg-white p-5" aria-labelledby="antecedentes">
        <h2 id="antecedentes" className="text-xl font-medium">2. Antecedentes <span className="text-base font-normal text-muted">(só quando o anunciante pede)</span></h2>
        <p className="mt-2 text-sm text-muted">
          Alguns anunciantes, como proprietários que mostram a própria casa, pedem a conferência de antecedentes criminais antes da visita.
          O portal faz a consulta com o seu consentimento e mostra ao anunciante só que ela foi feita. Vale por 90 dias.
        </p>
        {!backgroundAvailable() ? (
          <p className="mt-3 text-sm text-muted">Ainda não disponível.</p>
        ) : checkValid ? (
          <p className="mt-3 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-brand-900" data-testid="background-status">
            <IconShield size={18} /> Antecedentes conferidos, válido até {new Date(check!.expires_at!).toLocaleDateString("pt-BR")}.
          </p>
        ) : check?.status === "review" || check?.status === "pending" ? (
          <p className="mt-3 rounded-lg bg-surface px-3 py-2.5 text-sm" data-testid="background-status">
            Sua consulta está em análise pela equipe. Avisamos por e-mail em até 2 dias úteis.
          </p>
        ) : check?.status === "denied" ? (
          <p className="mt-3 rounded-lg bg-surface px-3 py-2.5 text-sm" data-testid="background-status">
            Não foi possível liberar visitas que exigem antecedentes. Visitas a anunciantes que não exigem a conferência continuam liberadas.
          </p>
        ) : approved ? (
          <div className="mt-4"><BackgroundForm back={back} /></div>
        ) : (
          <p className="mt-3 text-sm text-muted">Disponível depois que sua identidade for confirmada.</p>
        )}
      </section>
    </div>
  );
}
