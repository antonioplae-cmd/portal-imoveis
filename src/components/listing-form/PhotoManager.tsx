"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { deletePhoto, registerPhotos, reorderPhotos } from "@/app/(site)/painel/imoveis/actions";
import { dhashFromGray } from "@/lib/domain/dhash";
import { LISTING_RULES } from "@/config/rules";
import { mediaUrl } from "@/lib/urls";
import { IconChevronLeft, IconChevronRight } from "@/components/ui/icons";

type Photo = { id: string; storage_path: string };

async function processImage(file: File): Promise<{ blob: Blob; width: number; height: number; dhash: string; sha256: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LISTING_RULES.photoMaxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao converter a imagem"))), "image/webp", 0.85),
  );

  const small = document.createElement("canvas");
  small.width = 9;
  small.height = 8;
  const ctx = small.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, 9, 8);
  const px = ctx.getImageData(0, 0, 9, 8).data;
  const gray = Array.from({ length: 72 }, (_, i) => 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
  bitmap.close();

  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return { blob, width, height, dhash: dhashFromGray(gray), sha256 };
}

export function PhotoManager({ listingId, userId, photos }: { listingId: string; userId: string; photos: Photo[] }) {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const remaining = LISTING_RULES.maxPhotos - photos.length;

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = Array.from(files).filter((f) => f.type.startsWith("image/")).slice(0, remaining);
    if (!list.length) return setError("Escolha arquivos de imagem (JPG, PNG ou WEBP).");
    const supabase = createClient();
    const items = [];
    for (const [i, file] of list.entries()) {
      setProgress(`Enviando ${i + 1} de ${list.length}…`);
      try {
        const p = await processImage(file);
        const path = `${userId}/${listingId}/${crypto.randomUUID()}.webp`;
        const { error } = await supabase.storage.from("listing-media").upload(path, p.blob, { contentType: "image/webp", cacheControl: "31536000" });
        if (error) throw error;
        items.push({ path, width: p.width, height: p.height, sha256: p.sha256, dhash: p.dhash });
      } catch {
        setError(`Não foi possível enviar "${file.name}".`);
      }
    }
    setProgress("Salvando…");
    const r = await registerPhotos(listingId, items);
    setProgress(null);
    if (!r.ok) setError(r.error ?? "Não foi possível salvar as fotos.");
    else if (r.duplicates) setError(`${r.duplicates} foto(s) repetida(s) foram ignoradas.`);
    router.refresh();
  }

  function move(index: number, delta: number) {
    const ids = photos.map((p) => p.id);
    const j = index + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    start(async () => {
      await reorderPhotos(listingId, ids);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <label className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line p-8 text-center hover:border-brand-400 ${remaining <= 0 ? "pointer-events-none opacity-50" : ""}`}>
        <span className="font-semibold">Adicionar fotos</span>
        <span className="mt-1 text-sm text-muted">Até {LISTING_RULES.maxPhotos} fotos. Mínimo de {LISTING_RULES.minPhotos} para publicar. Reduzimos o tamanho antes de enviar.</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} disabled={!!progress || remaining <= 0} data-testid="photo-input" />
      </label>
      <div aria-live="polite" className="text-sm">
        {progress && <span className="text-muted">{progress}</span>}
        {error && <span role="alert" className="text-red-800">{error}</span>}
      </div>
      <p className="text-sm text-muted">{photos.length} de {LISTING_RULES.maxPhotos} fotos. A primeira é a capa.</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="photo-grid">
        {photos.map((p, i) => (
          <li key={p.id} className="relative overflow-hidden rounded-lg border border-line">
            <Image src={mediaUrl(p.storage_path)!} alt={`Foto ${i + 1}`} width={300} height={200} className="aspect-[3/2] w-full object-cover" />
            {i === 0 && <span className="absolute left-2 top-2 rounded bg-brand-900 px-2 py-0.5 text-xs font-semibold text-white">Capa</span>}
            <div className="flex items-center justify-between gap-1 p-1">
              <div className="flex">
                <button type="button" disabled={pending || i === 0} onClick={() => move(i, -1)} className="rounded p-1.5 hover:bg-surface disabled:opacity-30" aria-label={`Mover foto ${i + 1} para antes`}><IconChevronLeft size={18} /></button>
                <button type="button" disabled={pending || i === photos.length - 1} onClick={() => move(i, 1)} className="rounded p-1.5 hover:bg-surface disabled:opacity-30" aria-label={`Mover foto ${i + 1} para depois`}><IconChevronRight size={18} /></button>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => start(async () => { await deletePhoto(listingId, p.id); router.refresh(); })}
                className="rounded px-2 py-1 text-xs font-semibold text-red-800 hover:bg-red-50"
              >
                Excluir
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
