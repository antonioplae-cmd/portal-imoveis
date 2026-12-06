import { createAdminClient } from "@/lib/supabase/admin";
import { signedDocUrl } from "@/lib/server/storage";
import { DocPreview } from "@/components/forms/DocPreview";
import { inputClass } from "@/components/forms/ui";
import { resolveVisitorReport, reviewBackgroundCheck, reviewVisitorIdentity } from "../actions";

export const dynamic = "force-dynamic";

const REJECT_REASONS = [
  "Documento ilegível ou incompleto",
  "A selfie não permite confirmar que é a pessoa do documento",
  "O nome ou a data de nascimento não conferem com o documento",
  "Documento sem foto",
];

type Identity = { profile_id: string; full_name: string; birth_date: string; document_path: string; selfie_path: string; submitted_at: string; source: string };
type Check = { id: string; profile_id: string; provider: string; reference: string | null; findings: { kind: string; detail: string }[] | null; requested_at: string };
type Report = { id: string; visit_id: string; visitor_id: string; reason: string; created_at: string };

export default async function VisitorsQueue() {
  const db = createAdminClient();
  const [{ data: identities }, { data: checks }, { data: reports }] = await Promise.all([
    db.from("visitor_verifications").select("profile_id, full_name, birth_date, document_path, selfie_path, submitted_at, source").eq("status", "pending").eq("is_sample", false).order("submitted_at"),
    db.from("background_checks").select("id, profile_id, provider, reference, findings, requested_at").eq("status", "review").order("requested_at"),
    db.from("visitor_reports").select("id, visit_id, visitor_id, reason, created_at").eq("status", "open").order("created_at"),
  ]);
  const ids = (identities ?? []) as Identity[];
  const withUrls = await Promise.all(ids.map(async (r) => ({ ...r, docUrl: await signedDocUrl(r.document_path), selfieUrl: await signedDocUrl(r.selfie_path) })));
  const people = new Map<string, string>();
  const personIds = [...((checks ?? []) as Check[]).map((c) => c.profile_id), ...((reports ?? []) as Report[]).map((r) => r.visitor_id)];
  if (personIds.length) {
    const { data } = await db.from("visitor_verifications").select("profile_id, full_name").in("profile_id", personIds);
    for (const p of data ?? []) people.set(p.profile_id, p.full_name);
  }

  return (
    <div className="space-y-10">
      <section>
        <h1 className="text-2xl font-semibold">Visitantes</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Confira se o documento tem foto, se o nome e a data de nascimento batem com o cadastro e se a selfie mostra a mesma pessoa do documento.
          O CPF não aparece aqui: ele foi validado e guardado cifrado.
        </p>
        <h2 className="mt-6 text-lg font-semibold">Identidades para conferir</h2>
        {withUrls.length === 0 && <p className="mt-3 rounded-xl bg-surface p-5 text-center text-muted">Nenhuma identidade aguardando.</p>}
        <ul className="mt-3 space-y-5">
          {withUrls.map((r) => (
            <li key={r.profile_id} className="rounded-xl border border-line p-5" data-testid="identity-item">
              <p className="text-lg font-semibold">{r.full_name}</p>
              <p className="text-sm text-muted">Nascimento: {new Date(`${r.birth_date}T12:00:00`).toLocaleDateString("pt-BR")} · enviado em {new Date(r.submitted_at).toLocaleString("pt-BR")}</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <DocPreview url={r.docUrl} label="Documento" path={r.document_path} />
                <DocPreview url={r.selfieUrl} label="Selfie com o documento" path={r.selfie_path} />
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                <form action={reviewVisitorIdentity}>
                  <input type="hidden" name="profileId" value={r.profile_id} />
                  <input type="hidden" name="decision" value="approve" />
                  <button className="rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800">Confirmar identidade</button>
                </form>
                <form action={reviewVisitorIdentity} className="flex flex-1 flex-wrap items-end gap-2">
                  <input type="hidden" name="profileId" value={r.profile_id} />
                  <input type="hidden" name="decision" value="reject" />
                  <label className="min-w-64 flex-1 text-sm font-medium">
                    Motivo da recusa
                    <input name="reason" list="identity-reasons" required className={inputClass} />
                  </label>
                  <button className="rounded-lg border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-800 hover:bg-red-50">Recusar</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
        <datalist id="identity-reasons">{REJECT_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Antecedentes com registro</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Registro encontrado não é condenação. Confira se é a mesma pessoa (homônimos são comuns), se há condenação definitiva e se ela tem relação com a segurança de uma visita
          (por exemplo roubo, furto, violência). Processo em andamento ou condenação antiga já reabilitada não bloqueiam. O detalhe é apagado depois da decisão.
        </p>
        {(checks ?? []).length === 0 && <p className="mt-3 rounded-xl bg-surface p-5 text-center text-muted">Nenhuma consulta aguardando.</p>}
        <ul className="mt-3 space-y-4">
          {((checks ?? []) as Check[]).map((c) => (
            <li key={c.id} className="rounded-xl border border-line p-5" data-testid="background-item">
              <p className="font-semibold">{people.get(c.profile_id) ?? "-"}</p>
              <p className="text-sm text-muted">Provedor: {c.provider} · referência {c.reference ?? "-"} · {new Date(c.requested_at).toLocaleString("pt-BR")}</p>
              <ul className="mt-2 list-disc pl-5 text-sm">{(c.findings ?? []).map((f, i) => <li key={i}>{f.detail}</li>)}</ul>
              <div className="mt-4 flex gap-3">
                <form action={reviewBackgroundCheck}>
                  <input type="hidden" name="checkId" value={c.id} />
                  <input type="hidden" name="decision" value="clear" />
                  <button className="rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white">Liberar</button>
                </form>
                <form action={reviewBackgroundCheck}>
                  <input type="hidden" name="checkId" value={c.id} />
                  <input type="hidden" name="decision" value="denied" />
                  <button className="rounded-lg border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-800">Não liberar</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Denúncias de visitantes</h2>
        {(reports ?? []).length === 0 && <p className="mt-3 rounded-xl bg-surface p-5 text-center text-muted">Nenhuma denúncia aberta.</p>}
        <ul className="mt-3 space-y-4">
          {((reports ?? []) as Report[]).map((r) => (
            <li key={r.id} className="rounded-xl border border-line p-5" data-testid="visitor-report-item">
              <p className="font-semibold">{people.get(r.visitor_id) ?? "-"}</p>
              <p className="mt-1 whitespace-pre-line text-sm">{r.reason}</p>
              <p className="mt-1 text-xs text-muted">{new Date(r.created_at).toLocaleString("pt-BR")}</p>
              <div className="mt-4 flex gap-3">
                <form action={resolveVisitorReport}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <input type="hidden" name="decision" value="block" />
                  <button className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white">Bloquear visitante</button>
                </form>
                <form action={resolveVisitorReport}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <input type="hidden" name="decision" value="dismiss" />
                  <button className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold">Arquivar</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
