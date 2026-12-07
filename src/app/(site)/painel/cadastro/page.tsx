import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdvertiser } from "@/lib/data/advertiser";
import { getCities } from "@/lib/data/listings";
import { PhoneVerify } from "@/components/advertiser/PhoneVerify";
import { WhatsAppAlerts } from "@/components/advertiser/WhatsAppAlerts";
import { BrokerOnboardingForm, OwnerOnboardingForm } from "@/components/advertiser/OnboardingForms";
import { CreciStatus } from "@/components/advertiser/CreciStatus";
import { formatPhone } from "@/lib/domain/phone";
import { createClient } from "@/lib/supabase/server";
import { inputClass } from "@/components/forms/ui";
import { saveBrokerContact } from "./actions";

export const metadata: Metadata = { title: "Cadastro de anunciante", robots: { index: false } };

export default async function OnboardingPage({ searchParams }: PageProps<"/painel/cadastro">) {
  const adv = await getAdvertiser();
  if (!adv) redirect("/entrar?voltar=/painel/cadastro");
  const { tipo, contato, erro_contato, avisos } = await searchParams;
  const cities = (await getCities()).map(({ id, name, uf }) => ({ id, name, uf }));

  // Cadastro já feito: mostra os dados e o status (corretor reprovado pode reenviar)
  if (adv.owner) {
    return (
      <section>
        <h1 className="text-2xl font-semibold">Meu cadastro</h1>
        <dl className="mt-6 divide-y divide-line rounded-xl border border-line text-sm">
          <Row label="Tipo">Proprietário</Row>
          <Row label="Nome">{adv.owner.display_name}</Row>
          <Row label="CPF">Conferido (guardado cifrado)</Row>
          <Row label="Celular">{adv.profile.phone ? formatPhone(adv.profile.phone) : "-"}</Row>
          <Row label="Declaração de propriedade">{adv.owner.ownership_declared_at ? new Date(adv.owner.ownership_declared_at).toLocaleDateString("pt-BR") : "-"}</Row>
        </dl>
        <p className="mt-4 text-sm text-muted">Os anúncios de proprietário passam por uma revisão rápida antes de entrar no ar.</p>
        <WhatsAppAlerts profileId={adv.user.id} verifiedPhone={adv.profile.phone_verified_at ? adv.profile.phone : null} status={typeof avisos === "string" ? avisos : undefined} />
      </section>
    );
  }

  if (adv.broker && adv.broker.creci_status !== "rejected") {
    const { data: c } = await (await createClient())
      .from("broker_contacts")
      .select("whatsapp, public_email, office_phone, office_address")
      .eq("profile_id", adv.user.id)
      .maybeSingle();
    return (
      <section>
        <h1 className="text-2xl font-semibold">Meu cadastro</h1>
        <div className="mt-4"><CreciStatus broker={adv.broker} /></div>
        <dl className="mt-6 divide-y divide-line rounded-xl border border-line text-sm">
          <Row label="Nome profissional">{adv.broker.display_name}</Row>
          <Row label="CRECI">{adv.broker.creci} ({adv.broker.creci_uf})</Row>
          <Row label="Celular">{adv.profile.phone ? formatPhone(adv.profile.phone) : "-"}</Row>
          <Row label="Vitrine">
            {adv.broker.creci_status === "approved" ? <Link className="text-brand-700 underline" href={`/c/${adv.broker.slug}`}>/c/{adv.broker.slug}</Link> : "Disponível depois da aprovação"}
          </Row>
        </dl>

        <h2 id="contato" className="mt-10 scroll-mt-24 text-lg font-semibold">Contato público</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Aparece nos seus anúncios e na sua vitrine, no botão &quot;Ver telefone&quot;. Cada abertura conta nas estatísticas do anúncio.
        </p>
        {contato && <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">Contato público salvo.</p>}
        {typeof erro_contato === "string" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{erro_contato.slice(0, 200)}</p>}
        <div className="mt-4">
          <PhoneVerify verifiedPhone={adv.profile.phone_verified_at ? adv.profile.phone : null} help="Este é o celular que aparece no anúncio. Para trocar, confirme o número novo por código." />
        </div>
        <form action={saveBrokerContact} className="mt-4 space-y-4 rounded-xl border border-line p-5" aria-label="Contato público">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="whatsapp" defaultChecked={c?.whatsapp ?? true} className="mt-1" />
            <span>Este celular atende no WhatsApp (mostra o botão com mensagem pronta)</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">
              E-mail profissional
              <input name="publicEmail" type="email" maxLength={200} defaultValue={c?.public_email ?? ""} placeholder="contato@suaimobiliaria.com.br" className={inputClass} />
            </label>
            <label className="text-sm font-medium">
              Telefone do escritório
              <input name="officePhone" inputMode="tel" defaultValue={c?.office_phone ? formatPhone(c.office_phone) : ""} placeholder="(11) 3456-7890" className={inputClass} />
            </label>
          </div>
          <label className="block text-sm font-medium">
            Endereço do escritório
            <input name="officeAddress" maxLength={200} defaultValue={c?.office_address ?? ""} placeholder="Rua, número, bairro, cidade" className={inputClass} />
          </label>
          <button className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white">Salvar contato</button>
        </form>
        <WhatsAppAlerts profileId={adv.user.id} verifiedPhone={adv.profile.phone_verified_at ? adv.profile.phone : null} status={typeof avisos === "string" ? avisos : undefined} />
      </section>
    );
  }

  const kind = adv.broker ? "corretor" : tipo === "proprietario" || adv.user.role === "owner" ? "proprietario" : tipo === "corretor" || adv.user.role === "broker" ? "corretor" : null;

  return (
    <section>
      <h1 className="text-2xl font-semibold">Cadastro de anunciante</h1>
      {adv.broker?.creci_status === "rejected" && <div className="mt-4"><CreciStatus broker={adv.broker} /></div>}

      <div role="tablist" aria-label="Tipo de anunciante" className="mt-6 grid grid-cols-2 gap-2">
        {[
          { value: "corretor", title: "Sou corretor", hint: "Com CRECI ativo. Vários imóveis." },
          { value: "proprietario", title: "Sou proprietário", hint: "Anuncio o meu próprio imóvel." },
        ].map((t) => (
          <Link
            key={t.value}
            role="tab"
            aria-selected={kind === t.value}
            href={`/painel/cadastro?tipo=${t.value}`}
            replace
            className={`rounded-lg border p-3 text-sm ${kind === t.value ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-line hover:border-brand-300"}`}
          >
            <span className="block font-semibold">{t.title}</span>
            <span className="text-muted">{t.hint}</span>
          </Link>
        ))}
      </div>

      {kind && (
        <div className="mt-6 space-y-6">
          <PhoneVerify verifiedPhone={adv.profile.phone_verified_at ? adv.profile.phone : null} />
          {kind === "corretor" ? (
            <BrokerOnboardingForm
              userId={adv.user.id}
              cities={cities}
              phoneVerified={!!adv.profile.phone_verified_at}
              defaults={{
                displayName: adv.broker?.display_name ?? adv.user.fullName ?? "",
                creci: adv.broker?.creci,
                uf: adv.broker?.creci_uf,
                cityId: adv.broker?.city_id ?? adv.profile.city_id ?? undefined,
              }}
            />
          ) : (
            <OwnerOnboardingForm
              cities={cities}
              phoneVerified={!!adv.profile.phone_verified_at}
              defaults={{ displayName: adv.user.fullName ?? "", cityId: adv.profile.city_id ?? undefined }}
            />
          )}
        </div>
      )}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 p-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}
