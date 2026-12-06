import type { Metadata } from "next";
import { OWNER_LINK_ERRORS } from "@/lib/domain/visits";
import { findOwnerRequest } from "@/lib/visits/owner-approval";
import { formatVisitTime } from "@/lib/visits/format";
import { IconCheck, IconShield } from "@/components/ui/icons";
import { inputClass } from "@/components/forms/ui";
import { SITE } from "@/config/site";
import { decideAsOwner } from "./actions";

// O código do link não pode vazar para outros sites nem ir para buscadores
export const metadata: Metadata = { title: "Aprovar visita", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function OwnerApprovalPage({ params, searchParams }: PageProps<"/visita/proprietario/[token]">) {
  const { token } = await params;
  const { erro, resposta } = await searchParams;
  const req = await findOwnerRequest(token);
  const now = new Date().getTime(); // Server Component: uma vez por requisição

  if (!req) {
    return (
      <Shell>
        <h1 className="text-2xl font-semibold">Link inválido</h1>
        <p className="mt-2 text-muted">{OWNER_LINK_ERRORS.OWNER_LINK_INVALID}</p>
      </Shell>
    );
  }

  const open = !req.decidedAt && req.status === "awaiting_owner" && new Date(req.expiresAt).getTime() > now && new Date(req.scheduledAt).getTime() > now;
  const first = req.ownerName.split(" ")[0];

  return (
    <Shell>
      <p className="text-sm text-muted">Olá, {first}.</p>
      <h1 className="mt-1 text-2xl font-semibold">Pedido de visita ao seu imóvel</h1>

      {typeof resposta === "string" && (
        <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-brand-900">
          {resposta === "aprovada" ? "Visita aprovada. Avisamos o corretor e o visitante." : "Visita recusada. Avisamos o corretor e o visitante."}
        </p>
      )}
      {typeof erro === "string" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-red-800">{OWNER_LINK_ERRORS[erro] ?? OWNER_LINK_ERRORS.OWNER_LINK_INVALID}</p>}

      <dl className="mt-6 space-y-3 rounded-xl border border-line bg-white p-5 text-sm">
        <div>
          <dt className="text-muted">Imóvel</dt>
          <dd className="font-medium">{req.listingTitle}{req.listingLocation && <span className="font-normal text-muted"> · {req.listingLocation}</span>}</dd>
        </div>
        <div>
          <dt className="text-muted">Quando</dt>
          <dd className="text-lg font-semibold" data-testid="owner-visit-time">{formatVisitTime(req.scheduledAt)}</dd>
        </div>
        <div>
          <dt className="text-muted">Visitante</dt>
          <dd>
            <span className="font-medium">{req.visitorName}</span>
            <span className="mt-1 flex flex-wrap gap-2 text-xs">
              {req.identityApproved && <span className="flex items-center gap-1 rounded bg-brand-50 px-2 py-0.5 text-brand-900"><IconCheck size={12} /> Identidade confirmada (documento, selfie e CPF)</span>}
              {req.backgroundChecked && <span className="flex items-center gap-1 rounded bg-brand-50 px-2 py-0.5 text-brand-900"><IconShield size={12} /> Antecedentes conferidos</span>}
            </span>
          </dd>
        </div>
        {req.visitorNote && (
          <div>
            <dt className="text-muted">Recado do visitante</dt>
            <dd>&quot;{req.visitorNote}&quot;</dd>
          </div>
        )}
        <div>
          <dt className="text-muted">Corretor que acompanha</dt>
          <dd className="font-medium">{req.brokerName}{req.brokerCreci && <span className="font-normal text-muted"> · {req.brokerCreci}</span>}</dd>
        </div>
      </dl>

      {open ? (
        <div className="mt-6 space-y-4">
          <form action={decideAsOwner.bind(null, token)}>
            <input type="hidden" name="decision" value="approve" />
            <button className="w-full rounded-lg bg-brand-900 px-4 py-3 font-semibold text-white">Aprovar visita</button>
          </form>
          <form action={decideAsOwner.bind(null, token)} className="space-y-2 rounded-xl border border-line p-4">
            <input type="hidden" name="decision" value="decline" />
            <label className="block text-sm font-medium">
              Recado para o visitante (opcional)
              <input name="note" maxLength={300} placeholder="Ex.: prefiro no sábado de manhã" className={inputClass} />
            </label>
            <button className="w-full rounded-lg border border-line px-4 py-2.5 font-semibold hover:bg-surface">Recusar este horário</button>
          </form>
          <p className="text-xs text-muted">
            O {SITE.name} confirmou a identidade do visitante. O endereço exato só é mostrado a ele depois da sua aprovação.
            Se você não reconhece este corretor ou este imóvel, não aprove.
          </p>
        </div>
      ) : (
        <p className="mt-6 rounded-xl bg-surface p-5 text-center" data-testid="owner-decided">
          {req.decidedAt
            ? req.approved ? "Você aprovou esta visita." : "Você recusou esta visita."
            : req.status === "cancelled" ? "Esta visita foi cancelada." : OWNER_LINK_ERRORS.OWNER_LINK_EXPIRED}
        </p>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-lg px-4 py-10">{children}</div>;
}
