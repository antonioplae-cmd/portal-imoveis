import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdvertiser } from "@/lib/data/advertiser";
import { createClient } from "@/lib/supabase/server";
import { signedDocUrl } from "@/lib/server/storage";
import { VISIT_ERRORS, VISIT_STATUS_LABEL, type VisitStatus } from "@/lib/domain/visits";
import { formatVisitTime } from "@/lib/visits/format";
import { backgroundAvailable } from "@/lib/visits/verifiers";
import { IconCheck, IconShield } from "@/components/ui/icons";
import { inputClass } from "@/components/forms/ui";
import { ownerLinks } from "@/lib/visits/owner-approval";
import { cancelAdvertiserVisit, finishVisit, reportVisitor, resendOwnerLink, respondVisit, saveOwnerContact, saveVisitSettings } from "./actions";

export const metadata: Metadata = { title: "Visitas", robots: { index: false } };

type Row = {
  id: string; listing_id: string; listing_title: string; advertiser_kind: "broker" | "owner"; scheduled_at: string; status: VisitStatus; visitor_note: string | null; response_note: string | null;
  created_at: string; required_background: boolean; visitor_name: string | null; visitor_selfie_path: string | null;
  identity_approved: boolean; background_clear: boolean; reported: boolean;
  owner_contact_ok: boolean; owner_link_sent_at: string | null; owner_link_channel: string | null; owner_note: string | null;
};

const btn = "rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-surface";

export default async function AdvertiserVisitsPage({ searchParams }: PageProps<"/painel/visitas">) {
  const adv = await getAdvertiser();
  if (!adv) redirect("/entrar?voltar=/painel/visitas");
  const { erro, salvo, denuncia, proprietario, contato } = await searchParams;
  const supabase = await createClient();
  const [{ data: settings }, { data }] = await Promise.all([
    supabase.from("visit_settings").select("accepts_visits, require_background").eq("profile_id", adv.user.id).maybeSingle(),
    supabase.rpc("advertiser_visits", { p_limit: 200 }),
  ]);
  const rows = await Promise.all(((data ?? []) as Row[]).map(async (r) => ({ ...r, selfieUrl: await signedDocUrl(r.visitor_selfie_path, 1800) })));
  const accepts = settings?.accepts_visits ?? true;
  const requireBg = settings?.require_background ?? false;
  const canBackground = backgroundAvailable();
  const nowDate = new Date(); // Server Component: uma vez por requisição
  const now = nowDate.getTime();
  const links = await ownerLinks(rows.filter((r) => r.status === "awaiting_owner").map((r) => r.id), nowDate);
  const isBroker = rows.some((r) => r.advertiser_kind === "broker");

  return (
    <section>
      <h1 className="text-2xl font-semibold">Visitas</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Quem agenda pelo portal tem a identidade confirmada (documento com foto, selfie e CPF validado). Você vê o nome e a selfie para reconhecer a pessoa na porta.
      </p>
      {isBroker && (
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Nos imóveis que você anuncia como corretor, a visita só fica confirmada depois que o <strong>proprietário aprova</strong>: ao aceitar, ele recebe um link (por e-mail e pelo WhatsApp) para autorizar o horário, sem precisar de conta.
        </p>
      )}
      {typeof proprietario === "string" && (
        <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">
          {links.get(proprietario)?.ownerEmail ? "Link enviado ao proprietário por e-mail. " : ""}
          {links.get(proprietario)?.whatsapp ? "Mande também pelo WhatsApp no botão do pedido." : "Avisamos você e o visitante quando ele responder."}
        </p>
      )}
      {contato && <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">Contato do proprietário salvo.</p>}
      {salvo && <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">Regras de visita salvas.</p>}
      {denuncia && <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">Denúncia enviada. A equipe analisa e pode bloquear o visitante.</p>}
      {typeof erro === "string" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{VISIT_ERRORS[erro] ?? "Não foi possível mudar a visita."}</p>}

      <form action={saveVisitSettings} className="mt-6 space-y-3 rounded-xl border border-line bg-white p-5" aria-label="Regras de visita">
        <h2 className="font-semibold">Regras de visita</h2>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="accepts" defaultChecked={accepts} className="mt-1" />
          <span>Receber pedidos de visita pelo portal</span>
        </label>
        <label className={`flex items-start gap-2 text-sm ${canBackground ? "" : "opacity-60"}`}>
          <input type="checkbox" name="background" defaultChecked={requireBg} disabled={!canBackground} className="mt-1" />
          <span>
            Exigir conferência de antecedentes criminais do visitante
            <span className="block text-xs text-muted">
              {canBackground
                ? "O portal faz a consulta com o consentimento do visitante. Você vê só \"antecedentes conferidos\", sem detalhes. Pode reduzir o número de pedidos."
                : "Disponível quando o serviço de consulta estiver ligado."}
            </span>
          </span>
        </label>
        <button className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white">Salvar</button>
      </form>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-xl bg-surface p-6 text-center text-muted">Nenhum pedido de visita ainda.</p>
      ) : (
        <ul className="mt-6 space-y-4" data-testid="advertiser-visits">
          {rows.map((r) => {
            const future = new Date(r.scheduled_at).getTime() > now;
            const share = `Visita a imóvel: ${r.listing_title}\nQuando: ${formatVisitTime(r.scheduled_at)}\nVisitante: ${r.visitor_name ?? "-"} (identidade confirmada pelo portal)`;
            return (
              <li key={r.id} id={`visita-${r.id}`} className="scroll-mt-24 rounded-xl border border-line bg-white p-5" data-testid="visit-item">
                <div className="flex flex-wrap gap-4">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-surface">
                    {r.selfieUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária de bucket privado
                      <img src={r.selfieUrl} alt={`Selfie de ${r.visitor_name ?? "visitante"}`} className="h-full w-full object-cover" />
                    ) : (
                      <span className="grid h-full place-items-center text-2xl font-semibold text-muted">{(r.visitor_name ?? "?").charAt(0)}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{r.visitor_name ?? "Visitante"}</p>
                    <div className="mt-1 flex flex-wrap gap-2 text-xs">
                      {r.identity_approved && <span className="flex items-center gap-1 rounded bg-brand-50 px-2 py-0.5 text-brand-900"><IconCheck size={12} /> Identidade confirmada</span>}
                      {r.required_background && r.background_clear && <span className="flex items-center gap-1 rounded bg-brand-50 px-2 py-0.5 text-brand-900"><IconShield size={12} /> Antecedentes conferidos</span>}
                    </div>
                    <p className="mt-2 text-sm">{r.listing_title}</p>
                    <p className="text-sm"><strong>{formatVisitTime(r.scheduled_at)}</strong> · <span data-testid="visit-status">{VISIT_STATUS_LABEL[r.status]}</span></p>
                    {r.visitor_note && <p className="mt-1 text-sm text-muted">&quot;{r.visitor_note}&quot;</p>}
                    {r.status === "declined" && r.owner_note && <p className="mt-1 text-sm text-muted">Recado do proprietário: &quot;{r.owner_note}&quot;</p>}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4">
                  {r.status === "requested" && future && r.advertiser_kind === "broker" && !r.owner_contact_ok && (
                    <OwnerContactForm visitId={r.id} listingId={r.listing_id} title="Antes de aceitar: contato do proprietário" />
                  )}
                  {r.status === "requested" && future && (
                    <>
                      <form action={respondVisit}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="decision" value="accept" />
                        <button
                          disabled={r.advertiser_kind === "broker" && !r.owner_contact_ok}
                          className="rounded-lg bg-brand-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          {r.advertiser_kind === "broker" ? "Aceitar e pedir ao proprietário" : "Confirmar visita"}
                        </button>
                      </form>
                      <form action={respondVisit} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="decision" value="decline" />
                        <label className="text-sm">
                          <span className="sr-only">Recado (opcional)</span>
                          <input name="note" maxLength={300} placeholder="Recado (opcional)" className={`${inputClass} mt-0 py-1.5 text-sm`} />
                        </label>
                        <button className={btn}>Recusar</button>
                      </form>
                    </>
                  )}
                  {r.status === "awaiting_owner" && future && (() => {
                    const link = links.get(r.id);
                    return (
                      <div className="w-full space-y-3" data-testid="owner-approval">
                        <p className="text-sm">
                          Aguardando <strong>{link?.ownerName ?? "o proprietário"}</strong> aprovar.
                          {link && <> Link enviado {link.ownerEmail ? `para ${link.ownerEmail}` : ""}{link.ownerEmail && link.ownerPhone ? " e " : ""}{link.ownerPhone ? `para o WhatsApp ${link.ownerPhone}` : ""}.</>}
                          {link?.expired && <span className="text-red-800"> O link venceu: gere um novo.</span>}
                        </p>
                        <div className="flex flex-wrap items-end gap-2">
                          {link?.whatsapp && !link.expired && (
                            <a href={link.whatsapp} target="_blank" rel="noreferrer" className="rounded-lg bg-brand-900 px-3 py-1.5 text-sm font-semibold text-white">
                              Enviar ao proprietário pelo WhatsApp
                            </a>
                          )}
                          <form action={resendOwnerLink}>
                            <input type="hidden" name="id" value={r.id} />
                            <button className={btn}>{link?.ownerEmail ? "Reenviar link (novo)" : "Gerar link novo"}</button>
                          </form>
                          <form action={cancelAdvertiserVisit}>
                            <input type="hidden" name="id" value={r.id} />
                            <button className={btn}>Cancelar</button>
                          </form>
                        </div>
                        <details className="text-sm">
                          <summary className="cursor-pointer underline">Corrigir contato do proprietário</summary>
                          <OwnerContactForm visitId={r.id} listingId={r.listing_id} title="Contato do proprietário" />
                        </details>
                      </div>
                    );
                  })()}
                  {r.status === "confirmed" && future && (
                    <>
                      <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer" className={btn}>Avisar um contato de segurança</a>
                      <form action={cancelAdvertiserVisit}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className={btn}>Cancelar</button>
                      </form>
                    </>
                  )}
                  {r.status === "confirmed" && !future && (
                    <>
                      <form action={finishVisit}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="happened" value="1" />
                        <button className={btn}>Visita realizada</button>
                      </form>
                      <form action={finishVisit}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="happened" value="0" />
                        <button className={btn}>Não compareceu</button>
                      </form>
                    </>
                  )}
                  {r.reported ? (
                    <span className="text-sm text-muted">Denúncia enviada</span>
                  ) : (
                    <details className="ml-auto text-sm">
                      <summary className="cursor-pointer text-red-800 underline">Denunciar visitante</summary>
                      <form action={reportVisitor} className="mt-2 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <label className="min-w-64 flex-1">
                          <span className="sr-only">O que aconteceu</span>
                          <textarea name="reason" required minLength={5} maxLength={1000} rows={2} placeholder="O que aconteceu?" className={`${inputClass} text-sm`} />
                        </label>
                        <button className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-800">Enviar denúncia</button>
                      </form>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function OwnerContactForm({ visitId, listingId, title }: { visitId: string; listingId: string; title: string }) {
  return (
    <form action={saveOwnerContact} className="mt-2 w-full rounded-lg bg-surface p-4" aria-label={title}>
      <input type="hidden" name="visitId" value={visitId} />
      <input type="hidden" name="listingId" value={listingId} />
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-muted">Não aparece no anúncio. O proprietário recebe um link para aprovar o horário, sem precisar de conta. Informe o celular, o e-mail ou os dois.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium">
          Nome do proprietário
          <input name="ownerName" required maxLength={120} autoComplete="off" className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          Celular do proprietário
          <input name="ownerPhone" inputMode="tel" placeholder="(11) 98765-4321" autoComplete="off" className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          E-mail do proprietário
          <input name="ownerEmail" type="email" maxLength={200} autoComplete="off" className={inputClass} />
        </label>
      </div>
      <button className="mt-3 rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-surface">Salvar contato</button>
    </form>
  );
}
