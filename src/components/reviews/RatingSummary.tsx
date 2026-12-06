import { ratingDisplay } from "@/lib/domain/visits";
import { plural } from "@/lib/format";

/** "★ 4,7 · 12 avaliações"; com menos de 3 avaliações não mostra média */
export function RatingSummary({ average, reviews, compact = false }: { average: number | string | null | undefined; reviews: number | null | undefined; compact?: boolean }) {
  const shown = ratingDisplay(average, reviews);
  const n = reviews ?? 0;
  if (shown) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-ink" data-rating={shown.average} aria-label={`Nota ${shown.average} de 5, ${plural(n, "avaliação", "avaliações")}`}>
        <span aria-hidden className="text-accent-600">★</span>
        <strong className="font-semibold">{shown.average}</strong>
        <span className="text-muted">· {compact ? n : plural(n, "avaliação", "avaliações")}</span>
      </span>
    );
  }
  if (compact) return null;
  return <span className="text-xs text-muted" data-rating="none">{n > 0 ? `${plural(n, "avaliação", "avaliações")} (nota aparece a partir de 3)` : "Ainda sem avaliações"}</span>;
}
