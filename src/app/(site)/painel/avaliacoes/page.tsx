import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdvertiser } from "@/lib/data/advertiser";
import { brokerRating } from "@/lib/data/reviews";
import { createClient } from "@/lib/supabase/server";
import { VISIT_ERRORS } from "@/lib/domain/visits";
import { RatingSummary } from "@/components/reviews/RatingSummary";
import { Stars } from "@/components/reviews/ReviewList";
import { inputClass } from "@/components/forms/ui";
import { reportReview } from "@/app/(site)/conta/visitas/actions";
import { replyReview } from "../visitas/actions";

export const metadata: Metadata = { title: "Avaliações", robots: { index: false } };

type Review = { id: string; reviewer_name: string; rating: number; comment: string | null; reply: string | null; status: string; created_at: string };

export default async function BrokerReviewsPage({ searchParams }: PageProps<"/painel/avaliacoes">) {
  const adv = await getAdvertiser();
  if (!adv) redirect("/entrar?voltar=/painel/avaliacoes");
  const { erro, denuncia } = await searchParams;
  if (!adv.broker) {
    return <p className="rounded-xl bg-surface p-6 text-muted">Avaliações são para corretores.</p>;
  }
  const supabase = await createClient();
  const [{ data }, rating] = await Promise.all([
    supabase.from("broker_reviews").select("id, reviewer_name, rating, comment, reply, status, created_at").eq("broker_id", adv.user.id).order("created_at", { ascending: false }).limit(200),
    brokerRating(adv.user.id),
  ]);
  const reviews = (data ?? []) as Review[];

  return (
    <section>
      <h1 className="text-2xl font-semibold">Avaliações</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Só quem agendou visita com você pelo portal pode avaliar. Responda com educação: a resposta é pública e mostra como você atende.
        A nota não muda a ordem dos anúncios na busca. {adv.broker.slug && <Link href={`/c/${adv.broker.slug}#avaliacoes`} className="underline">Ver na minha vitrine</Link>}
      </p>
      <div className="mt-3"><RatingSummary average={rating.average} reviews={rating.reviews} /></div>
      {denuncia && <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">Denúncia enviada. A avaliação continua no ar até a equipe decidir.</p>}
      {typeof erro === "string" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{VISIT_ERRORS[erro] ?? "Não foi possível salvar."}</p>}

      {reviews.length === 0 ? (
        <p className="mt-6 rounded-xl bg-surface p-6 text-center text-muted">Nenhuma avaliação ainda.</p>
      ) : (
        <ul className="mt-6 space-y-4" data-testid="broker-reviews">
          {reviews.map((r) => (
            <li key={r.id} className={`rounded-xl border border-line bg-white p-5 ${r.status === "removed" ? "opacity-60" : ""}`}>
              <p className="text-sm"><Stars rating={r.rating} /> <span className="ml-1 font-medium">{r.reviewer_name}</span> <span className="text-xs text-muted">· {new Date(r.created_at).toLocaleDateString("pt-BR")}</span></p>
              {r.status === "removed" && <p className="mt-1 text-xs text-muted">Removida pela moderação.</p>}
              {r.comment && <p className="mt-2 whitespace-pre-line text-sm">{r.comment}</p>}
              {r.status === "published" && (
                <>
                  <form action={replyReview} className="mt-3 space-y-2">
                    <input type="hidden" name="id" value={r.id} />
                    <label className="block text-sm font-medium">
                      Sua resposta pública
                      <textarea name="reply" rows={2} maxLength={1000} defaultValue={r.reply ?? ""} className={`${inputClass} text-sm`} />
                    </label>
                    <button className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-surface">{r.reply ? "Atualizar resposta" : "Responder"}</button>
                  </form>
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-muted underline">Denunciar avaliação falsa ou ofensiva</summary>
                    <form action={reportReview} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="voltar" value="/painel/avaliacoes" />
                      <label className="min-w-64 flex-1">
                        <span className="sr-only">Motivo</span>
                        <input name="reason" required minLength={5} maxLength={1000} placeholder="Motivo" className={`${inputClass} mt-0 py-1.5 text-sm`} />
                      </label>
                      <button className="rounded-lg border border-line px-3 py-1.5 text-sm">Enviar</button>
                    </form>
                  </details>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
