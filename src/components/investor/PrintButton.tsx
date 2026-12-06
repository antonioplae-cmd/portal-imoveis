"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium hover:bg-surface print:hidden">
      Imprimir ou salvar em PDF
    </button>
  );
}
