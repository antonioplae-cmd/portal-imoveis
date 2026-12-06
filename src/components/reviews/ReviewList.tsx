import type { PublicReview } from "@/lib/data/reviews";
import { reportReview } from "@/app/(site)/conta/visitas/actions";
import { inputClass } from "@/components/forms/ui";

export function Stars({ rating }: { rating: number }) {
  return (
    <span aria-label={`${rating} de 5`} className="text-accent-600">
      {"★".repeat(rating)}
      <span className="text-line">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

/** Lista pública de avaliações, com a resposta do corretor e o link de denúncia */
export function ReviewList({ reviews, brokerName, back, canReport }: { reviews: PublicReview[]; brokerName: string; back: string; canReport: boolean }) {
  if (!reviews.length) return <p className="mt-3 text-sm text-muted">Ainda sem avaliações. Só quem visitou um imóvel pelo portal pode avaliar.</p>;
  return (
    <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-white" data-testid="review-list">
      {reviews.map((r) => (
        <li key={r.id} className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm"><Stars rating={r.rating} /> <span className="ml-1 font-medium">{r.reviewer_name}</span></p>
            <p className="text-xs text-muted">Visitou pelo portal · {new Date(r.created_at).toLocaleDateString("pt-BR")}</p>
          </div>
          {r.comment && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{r.comment}</p>}
          {r.reply && (
            <div className="mt-3 rounded-lg bg-surface p-3 text-sm">
              <p className="text-xs font-medium text-muted">Resposta de {brokerName}</p>
              <p className="mt-1 whitespace-pre-line">{r.reply}</p>
            </div>
          )}
          {canReport && (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-muted underline">Denunciar avaliação</summary>
              <form action={reportReview} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="voltar" value={back} />
                <label className="min-w-56 flex-1">
                  <span className="sr-only">Motivo</span>
                  <input name="reason" required minLength={5} maxLength={1000} placeholder="Por que esta avaliação não é verdadeira ou é ofensiva?" className={`${inputClass} mt-0 py-1.5 text-sm`} />
                </label>
                <button className="rounded-lg border border-line px-3 py-1.5 text-sm">Enviar</button>
              </form>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
