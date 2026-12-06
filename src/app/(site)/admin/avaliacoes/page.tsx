import { createAdminClient } from "@/lib/supabase/admin";
import { inputClass } from "@/components/forms/ui";
import { Stars } from "@/components/reviews/ReviewList";
import { moderateReview } from "../actions";

export const dynamic = "force-dynamic";

const REMOVE_REASONS = [
  "Ofensiva, discriminatória ou com xingamentos",
  "Não fala do atendimento do corretor",
  "Dados pessoais de terceiros",
  "Indícios de avaliação combinada ou falsa",
];

type Report = { id: string; review_id: string; reason: string; created_at: string };
type Review = { id: string; broker_id: string; reviewer_name: string; rating: number; comment: string | null; reply: string | null; created_at: string; brokers: { display_name: string } | null };

export default async function ReviewModeration() {
  const db = createAdminClient();
  const { data: reports } = await db.from("review_reports").select("id, review_id, reason, created_at").eq("status", "open").order("created_at");
  const byReview = new Map<string, Report[]>();
  for (const r of (reports ?? []) as Report[]) byReview.set(r.review_id, [...(byReview.get(r.review_id) ?? []), r]);
  const { data: reviews } = byReview.size
    ? await db.from("broker_reviews").select("id, broker_id, reviewer_name, rating, comment, reply, created_at, brokers(display_name)").in("id", [...byReview.keys()]).eq("status", "published")
    : { data: [] };

  return (
    <div>
      <h1 className="text-2xl font-semibold">Avaliações denunciadas</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        Remova só o que viola as regras: ofensas, discriminação, dados pessoais, texto que não fala do atendimento ou indício de fraude.
        Crítica negativa e verdadeira fica no ar, mesmo que o corretor não goste.
      </p>
      {(reviews ?? []).length === 0 && <p className="mt-8 rounded-xl bg-surface p-6 text-center text-muted">Nenhuma denúncia aberta.</p>}
      <ul className="mt-6 space-y-5">
        {((reviews ?? []) as unknown as Review[]).map((r) => (
          <li key={r.id} className="rounded-xl border border-line p-5" data-testid="review-report-item">
            <p className="text-sm text-muted">Corretor: <strong className="text-ink">{r.brokers?.display_name ?? "-"}</strong></p>
            <p className="mt-2 text-sm"><Stars rating={r.rating} /> <span className="font-medium">{r.reviewer_name}</span> · {new Date(r.created_at).toLocaleDateString("pt-BR")}</p>
            {r.comment && <p className="mt-2 whitespace-pre-line rounded-lg bg-surface p-3 text-sm">{r.comment}</p>}
            {r.reply && <p className="mt-2 text-sm text-muted">Resposta: {r.reply}</p>}
            <p className="mt-3 text-sm font-medium">Denúncias</p>
            <ul className="list-disc pl-5 text-sm">{(byReview.get(r.id) ?? []).map((d) => <li key={d.id}>{d.reason}</li>)}</ul>
            <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
              <form action={moderateReview}>
                <input type="hidden" name="reviewId" value={r.id} />
                <input type="hidden" name="decision" value="keep" />
                <button className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold">Manter no ar</button>
              </form>
              <form action={moderateReview} className="flex flex-1 flex-wrap items-end gap-2">
                <input type="hidden" name="reviewId" value={r.id} />
                <input type="hidden" name="decision" value="remove" />
                <label className="min-w-64 flex-1 text-sm font-medium">
                  Motivo da remoção
                  <input name="reason" list="remove-reasons" required className={inputClass} />
                </label>
                <button className="rounded-lg border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-800">Remover</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      <datalist id="remove-reasons">{REMOVE_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
    </div>
  );
}
