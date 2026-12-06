/** Prévia de documento privado (URL assinada temporária) nas filas da equipe */
export function DocPreview({ url, label, path }: { url: string | null; label: string; path: string | null }) {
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
