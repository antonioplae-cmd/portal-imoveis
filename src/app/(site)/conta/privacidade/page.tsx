import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DeleteAccountForm } from "@/components/account/DeleteAccountForm";
import { LEGAL } from "@/config/legal";

export const metadata: Metadata = { title: "Privacidade e dados", robots: { index: false } };

export default async function PrivacyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta/privacidade");
  const { data: consents } = await createAdminClient()
    .from("consents")
    .select("purpose, text_version, granted_at, revoked_at")
    .eq("profile_id", user.id)
    .order("granted_at", { ascending: false })
    .limit(20);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm"><Link href="/conta" className="text-brand-700 underline">Minha conta</Link></p>
      <h1 className="mt-2 text-2xl font-semibold">Privacidade e dados</h1>
      <p className="mt-1 text-muted">
        Seus direitos pela LGPD (Lei 13.709/2018). Detalhes na <Link href="/privacidade" className="text-brand-700 underline">Política de privacidade</Link>.
      </p>

      <section className="mt-8 rounded-xl border border-line p-5" aria-labelledby="baixar">
        <h2 id="baixar" className="text-lg font-semibold">Baixar meus dados</h2>
        <p className="mt-1 text-sm text-muted">
          Um arquivo JSON com o que o site guarda sobre você: conta, anúncios, favoritos, alertas, contatos enviados, visitas, avaliações, consentimentos e assinaturas.
        </p>
        <a href="/conta/meus-dados" download className="mt-4 inline-block rounded-lg border border-line px-4 py-2.5 font-semibold hover:bg-surface">Baixar meus dados</a>
      </section>

      <section className="mt-6 rounded-xl border border-line p-5" aria-labelledby="consentimentos">
        <h2 id="consentimentos" className="text-lg font-semibold">Consentimentos registrados</h2>
        {consents?.length ? (
          <ul className="mt-3 divide-y divide-line text-sm">
            {consents.map((c, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{CONSENT_LABEL[c.purpose] ?? c.purpose} <span className="text-muted">· versão {c.text_version}</span></span>
                <span className="text-muted">{new Date(c.granted_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}{c.revoked_at ? " · revogado" : ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">Nenhum consentimento registrado.</p>
        )}
        <p className="mt-3 text-sm text-muted">
          Para corrigir dados, use as telas da conta e do painel. Outros pedidos (revogar consentimento, saber com quem compartilhamos): {LEGAL.dpoEmail}.
        </p>
      </section>

      <section className="mt-6 rounded-xl border border-red-200 p-5" aria-labelledby="excluir">
        <h2 id="excluir" className="text-lg font-semibold text-red-900">Excluir minha conta</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Saem: conta, anúncios e fotos, favoritos, alertas, visitas, avaliações escritas, documentos de identidade e CRECI.</li>
          <li>Contatos que você enviou a anunciantes ficam sem nome, telefone e mensagem.</li>
          <li>Se você teve assinatura, o histórico de pagamentos fica guardado por 5 anos, sem dados de contato, porque a lei exige.</li>
          <li>Assinatura ativa precisa ser cancelada antes. Não dá para desfazer a exclusão.</li>
        </ul>
        <DeleteAccountForm />
      </section>
    </div>
  );
}

const CONSENT_LABEL: Record<string, string> = {
  terms_and_privacy: "Termos de uso e política de privacidade",
  contact_by_advertiser: "Contato do anunciante sobre um imóvel",
  whatsapp_notifications: "Avisos pelo WhatsApp (desligue em Meu cadastro, no painel)",
  visitor_identity: "Conferência de identidade para visitas",
  background_check: "Conferência de antecedentes",
  creci_declaration: "Declaração do CRECI",
  ownership_declaration: "Declaração de proprietário do imóvel",
};
