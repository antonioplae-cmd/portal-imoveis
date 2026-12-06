import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { getListing } from "@/lib/data/listings";
import { createClient } from "@/lib/supabase/server";
import { listingUrl } from "@/lib/urls";
import { formatBRL } from "@/lib/format";
import { VisitRequestForm } from "@/components/visits/VisitRequestForm";
import { visitInputBounds } from "@/lib/domain/visits";
import { IconCheck, IconShield } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Agendar visita", robots: { index: false } };

export default async function ScheduleVisitPage({ params }: PageProps<"/visitas/agendar/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const here = `/visitas/agendar/${id}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=${encodeURIComponent(here)}`);
  const listing = await getListing(id);
  if (!listing || listing.status !== "active") notFound();

  const supabase = await createClient();
  const [{ data: rules }, { data: identity }, { data: checks }] = await Promise.all([
    supabase.rpc("listing_visit_rules", { p_listing: id }).maybeSingle<{ accepts_visits: boolean; require_background: boolean }>(),
    supabase.from("visitor_verifications").select("status, blocked_at").eq("profile_id", user.id).maybeSingle(),
    supabase.from("background_checks").select("status, expires_at").eq("profile_id", user.id).eq("status", "clear").gt("expires_at", new Date().toISOString()).limit(1),
  ]);
  const own = listing.advertiser_id === user.id;
  const identityOk = identity?.status === "approved" && !identity.blocked_at;
  const needsBackground = !!rules?.require_background;
  const backgroundOk = !needsBackground || (checks?.length ?? 0) > 0;
  const verifyUrl = (extra = "") => `/conta/verificacao?voltar=${encodeURIComponent(here)}${extra}`;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Link href={listingUrl(listing)} className="text-sm text-muted underline">← Voltar para o imóvel</Link>
      <h1 className="mt-3 text-3xl font-medium">Agendar visita</h1>
      <p className="mt-1 text-muted">{listing.title} · {formatBRL(listing.price_cents)}</p>

      <div className="mt-6 rounded-xl bg-surface p-4 text-sm">
        <p className="flex items-start gap-2 font-medium"><IconShield size={18} className="mt-0.5 shrink-0" /> Visita segura</p>
        <p className="mt-1 text-muted">
          Toda visita pelo portal tem a identidade do visitante confirmada. {listing.advertiser_name} vê seu nome e sua selfie e confirma o horário.
          {listing.advertiser_kind === "broker" && " Depois, o proprietário do imóvel também aprova o horário (ele vê só seu primeiro nome e a confirmação da identidade)."}
          {" "}O endereço exato aparece depois da confirmação.
        </p>
      </div>

      {own ? (
        <p className="mt-6 rounded-lg bg-surface p-4">Este anúncio é seu. Os pedidos de visita chegam em <Link href="/painel/visitas" className="underline">Painel → Visitas</Link>.</p>
      ) : identity?.blocked_at ? (
        <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-red-800">Sua conta não pode agendar visitas. Fale com o suporte.</p>
      ) : rules && !rules.accepts_visits ? (
        <p className="mt-6 rounded-lg bg-surface p-4">O anunciante não recebe pedidos de visita pelo portal. Use o botão de contato na página do imóvel.</p>
      ) : (
        <ol className="mt-6 space-y-4">
          <Step done={identityOk} n={1} title="Identidade confirmada">
            {identityOk ? null : identity?.status === "pending" ? (
              <p className="text-sm text-muted">Sua identidade está em conferência. Avisamos por e-mail.</p>
            ) : (
              <Link href={verifyUrl()} className="inline-block rounded-lg bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white">Confirmar minha identidade</Link>
            )}
          </Step>
          {needsBackground && (
            <Step done={backgroundOk} n={2} title="Antecedentes conferidos (pedido pelo anunciante)">
              {backgroundOk ? null : identityOk ? (
                <Link href={verifyUrl("&antecedentes=1")} className="inline-block rounded-lg bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white">Fazer a conferência</Link>
              ) : (
                <p className="text-sm text-muted">Depois da identidade.</p>
              )}
            </Step>
          )}
          <Step done={false} n={needsBackground ? 3 : 2} title="Escolha o horário">
            {identityOk && backgroundOk ? <VisitRequestForm listingId={id} {...visitInputBounds(new Date())} /> : <p className="text-sm text-muted">Disponível depois das etapas acima.</p>}
          </Step>
        </ol>
      )}
    </div>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <li className="rounded-xl border border-line bg-white p-5" data-step-done={done ? "1" : "0"}>
      <p className="flex items-center gap-2 font-medium">
        <span className={`grid h-7 w-7 place-items-center rounded-full text-sm ${done ? "bg-brand-900 text-paper" : "bg-surface text-ink"}`}>{done ? <IconCheck size={16} /> : n}</span>
        {title}
      </p>
      {children && <div className="mt-3">{children}</div>}
    </li>
  );
}
