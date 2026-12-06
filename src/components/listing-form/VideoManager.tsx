"use client";

import { useRef, useState, useTransition } from "react";
import { videoDurationProblem, videoFileProblem } from "@/lib/domain/video";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { deleteVideo, registerVideo } from "@/app/(site)/painel/imoveis/actions";
import { LISTING_RULES } from "@/config/rules";
import { mediaUrl } from "@/lib/urls";

type Video = { storage_path: string; poster_path: string | null; duration_s: number | null };

/** Lê duração e tamanho do vídeo e tira a capa de um quadro perto de 1 s */
function inspect(file: File): Promise<{ duration: number; width: number; height: number; poster: Blob }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    el.src = url;
    const fail = () => { URL.revokeObjectURL(url); reject(new Error("video")); };
    el.onerror = fail;
    el.onloadedmetadata = () => {
      el.currentTime = Math.min(1, el.duration / 2);
    };
    el.onseeked = () => {
      const scale = Math.min(1, 1280 / Math.max(el.videoWidth, el.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(el.videoWidth * scale);
      canvas.height = Math.round(el.videoHeight * scale);
      canvas.getContext("2d")!.drawImage(el, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        URL.revokeObjectURL(url);
        if (!blob) return fail();
        resolve({ duration: el.duration, width: el.videoWidth, height: el.videoHeight, poster: blob });
      }, "image/webp", 0.75);
    };
  });
}

export function VideoManager({ listingId, userId, video, inFeed }: { listingId: string; userId: string; video: Video | null; inFeed: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    const fileProblem = videoFileProblem(file.type, file.size);
    if (fileProblem) return setError(fileProblem);
    setProgress("Lendo o vídeo…");
    let info;
    try {
      info = await inspect(file);
    } catch {
      setProgress(null);
      return setError("Não foi possível ler este vídeo. Tente outro arquivo MP4.");
    }
    const durationProblem = videoDurationProblem(info.duration);
    if (durationProblem) {
      setProgress(null);
      return setError(durationProblem);
    }
    const supabase = createClient();
    const base = `${userId}/${listingId}/${crypto.randomUUID()}`;
    const ext = file.type === "video/webm" ? "webm" : "mp4";
    setProgress("Enviando o vídeo…");
    const [v, p] = await Promise.all([
      supabase.storage.from("listing-media").upload(`${base}.${ext}`, file, { contentType: file.type, cacheControl: "31536000" }),
      supabase.storage.from("listing-media").upload(`${base}.webp`, info.poster, { contentType: "image/webp", cacheControl: "31536000" }),
    ]);
    if (v.error || p.error) {
      setProgress(null);
      return setError("Não foi possível enviar o vídeo. Confira a conexão e tente de novo.");
    }
    setProgress("Salvando…");
    const r = await registerVideo(listingId, { path: `${base}.${ext}`, posterPath: `${base}.webp`, durationS: info.duration, width: info.width, height: info.height });
    setProgress(null);
    if (!r.ok) setError(r.error ?? "Não foi possível salvar o vídeo.");
    router.refresh();
  }

  return (
    <section className="mt-8 space-y-3 border-t border-line pt-6" aria-labelledby="video-title">
      <h2 id="video-title" className="text-lg font-semibold">Vídeo (opcional)</h2>
      <p className="text-sm text-muted">
        Um vídeo vertical de até {LISTING_RULES.videoMaxSeconds} segundos e {LISTING_RULES.videoMaxMb} MB, gravado no celular em pé.
        Aparece na página do imóvel{inFeed ? " e no feed de vídeos." : "."}
      </p>
      {!inFeed && (
        <p className="rounded-lg bg-surface p-3 text-sm">
          O feed de vídeos faz parte dos planos Essencial, Destaque, Topo e Imobiliária. <Link href="/planos" className="font-semibold text-brand-700 underline">Ver planos</Link>
        </p>
      )}
      {video ? (
        <div className="flex flex-wrap items-start gap-4" data-testid="video-current">
          <video controls preload="metadata" poster={mediaUrl(video.poster_path) ?? undefined} className="h-64 rounded-lg bg-black" src={mediaUrl(video.storage_path)!} />
          <div className="space-y-2 text-sm">
            <p>{video.duration_s ? `${Math.round(video.duration_s)} segundos` : "Vídeo enviado"}</p>
            <button type="button" onClick={() => input.current?.click()} disabled={!!progress} className="block rounded-lg border border-line px-3 py-1.5 font-semibold hover:bg-surface">Trocar vídeo</button>
            <button type="button" disabled={pending} onClick={() => start(async () => { await deleteVideo(listingId); router.refresh(); })} className="block rounded-lg px-3 py-1.5 font-semibold text-red-800 hover:bg-red-50">Excluir vídeo</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => input.current?.click()} disabled={!!progress} className="w-full rounded-xl border-2 border-dashed border-line p-6 text-center font-semibold hover:border-brand-400">
          Adicionar vídeo
        </button>
      )}
      <input ref={input} type="file" accept="video/mp4,video/webm" className="sr-only" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} data-testid="video-input" />
      <div aria-live="polite" className="text-sm">
        {progress && <span className="text-muted">{progress}</span>}
        {error && <span role="alert" className="text-red-800">{error}</span>}
      </div>
    </section>
  );
}
