import { createAdminClient } from "@/lib/supabase/admin";
import { creciConsultUrl } from "@/config/creci";
import { formatPhone } from "@/lib/domain/phone";
import { namesMatch, type Uf } from "@/lib/domain/creci";
import type { CreciCheckResult } from "@/lib/creci/verifier";
import { reviewCreci } from "../actions";
import { inputClass } from "@/components/forms/ui";

export const dynamic = "force-dynamic";

type Row = {
  profile_id: string;
  display_name: string;
  creci: string;
  creci_uf: Uf;
  creci_status: string;
  creci_submitted_at: string | null;
  creci_document_path: string | null;
  selfie_path: string | null;
  creci_check: CreciCheckResult | null;
  creci_rejection_reason: string | null;
  profiles: { full_name: string | null; phone: string | null; phone_verified_at: string | null } | null;
  cities: { name: string; uf: string } | null;
};

const REJECT_REASONS = [
  "Número não encontrado na consulta do CRECI regional",
  "Inscrição inativa, suspensa ou cancelada",
  "O nome do cadastro não confere com o do CRECI",
  "Documento ilegível ou incompleto",
  "A selfie não permite confirmar a identidade",
];

export default async function CreciQueue() {
  const db = createAdminClient();
  const { data } = await db
    .from("brokers")
    .select("profile_id, display_name, creci, creci_uf, creci_status, creci_submitted_at, creci_document_path, selfie_path, creci_check, creci_rejection_reason, profiles!brokers_profile_id_fkey(full_name, phone, phone_verified_at), cities(name, uf)")
    .eq("creci_status", "pending")
    .eq("is_sample", false)
    .order("creci_submitted_at", { ascending: true });
  const rows = (data ?? []) as unknown as Row[];

  const sign = async (path: string | null) =>
    path ? (await db.storage.from("verification-docs").createSignedUrl(path, 3600)).data?.signedUrl ?? null : null;
  const withUrls = await Promise.all(rows.map(async (r) => ({ ...r, docUrl: await sign(r.creci_document_path), selfieUrl: await sign(r.selfie_path) })));

  return (
    <div>
      <h1 className="text-2xl font-semibold">Verificação de CRECI</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        Para cada cadastro: (1) abra a consulta pública do CRECI regional e confirme que o número existe, está ativo e pertence ao nome informado;
        (2) confira se a carteira e a selfie mostram a mesma pessoa e o mesmo número. Só aprove se as duas coisas baterem.
      </p>
      {withUrls.length === 0 && <p className="mt-8 rounded-xl bg-surface p-6 text-center text-muted">Nenhum cadastro aguardando verificação.</p>}
      <ul className="mt-6 space-y-6">
        {withUrls.map((r) => {
          const fullName = r.profiles?.full_name ?? "";
          return (
            <li key={r.profile_id} className="rounded-xl border border-line p-5" data-testid="creci-item">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-lg font-semibold">{r.display_name}</p>
                  <p className="text-sm text-muted">
                    Nome da conta: {fullName || "-"}
                    {fullName && !namesMatch(fullName, r.display_name) && <span className="ml-2 rounded bg-amber-100 px-1.5 text-amber-900">nomes diferentes</span>}
                  </p>
                  <p className="text-sm text-muted">
                    Celular: {r.profiles?.phone ? formatPhone(r.profiles.phone) : "-"} {r.profiles?.phone_verified_at && "(confirmado)"} · {r.cities ? `${r.cities.name}-${r.cities.uf}` : "-"}
                  </p>
                  <p className="text-sm text-muted">Enviado em {r.creci_submitted_at ? new Date(r.creci_submitted_at).toLocaleString("pt-BR") : "-"}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-xl font-bold">CRECI {r.creci} · {r.creci_uf}</p>
                  <a href={creciConsultUrl(r.creci_uf, r.creci)} target="_blank" rel="noreferrer" className="mt-1 inline-block rounded-lg bg-brand-900 px-3 py-2 text-sm font-semibold text-white">
                    Abrir consulta do CRECI-{r.creci_uf} ↗
                  </a>
                  <p className="mt-1 text-xs text-muted">
                    Verificação automática: {r.creci_check?.source === "manual" ? "não configurada (conferência manual)" : `${r.creci_check?.status ?? "-"} (${r.creci_check?.source ?? "-"})`}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <DocPreview url={r.docUrl} label="Carteira do CRECI" path={r.creci_document_path} />
                <DocPreview url={r.selfieUrl} label="Selfie com a carteira" path={r.selfie_path} />
              </div>

              <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                <form action={reviewCreci}>
                  <input type="hidden" name="profileId" value={r.profile_id} />
                  <input type="hidden" name="decision" value="approve" />
                  <button className="rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800">Aprovar CRECI</button>
                </form>
                <form action={reviewCreci} className="flex flex-1 flex-wrap items-end gap-2">
                  <input type="hidden" name="profileId" value={r.profile_id} />
                  <input type="hidden" name="decision" value="reject" />
                  <label className="min-w-64 flex-1 text-sm font-medium">
                    Motivo da reprovação
                    <input name="reason" list="reject-reasons" required className={inputClass} />
                  </label>
                  <button className="rounded-lg border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-800 hover:bg-red-50">Reprovar</button>
                </form>
              </div>
            </li>
          );
        })}
      </ul>
      <datalist id="reject-reasons">
        {REJECT_REASONS.map((r) => <option key={r} value={r} />)}
      </datalist>
    </div>
  );
}

function DocPreview({ url, label, path }: { url: string | null; label: string; path: string | null }) {
  const isPdf = path?.toLowerCase().endsWith(".pdf");
  return (
    <figure className="rounded-lg border border-line p-2">
      <figcaption className="mb-2 text-sm font-medium">{label}</figcaption>
      {!url ? (
        <p className="text-sm text-muted">Arquivo não enviado</p>
      ) : isPdf ? (
        <a href={url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-700 underline">Abrir PDF ↗</a>
      ) : (
        <a href={url} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária de bucket privado */}
          <img src={url} alt={label} className="max-h-72 w-full rounded object-contain" />
        </a>
      )}
    </figure>
  );
}
