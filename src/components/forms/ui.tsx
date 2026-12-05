export const inputClass =
  "mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2.5 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200 disabled:bg-surface";
export const primaryButton =
  "inline-flex items-center justify-center rounded-lg bg-brand-900 px-5 py-2.5 font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60";
export const secondaryButton =
  "inline-flex items-center justify-center rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-semibold hover:bg-surface disabled:cursor-not-allowed disabled:opacity-60";

export function FormAlert({ error, message }: { error?: string | null; message?: string | null }) {
  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>;
  if (message) return <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">{message}</p>;
  return null;
}

/** Faixa que mostra o código simulado (só quando o envio por SMS/WhatsApp ainda não está ligado) */
export function DevCodeNotice({ code }: { code?: string }) {
  if (!code) return null;
  return (
    <p className="rounded-lg border border-dashed border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      Versão de teste: o envio por SMS/WhatsApp ainda não está ligado. Seu código é <strong data-testid="dev-code" className="font-mono tracking-widest">{code}</strong>
    </p>
  );
}
