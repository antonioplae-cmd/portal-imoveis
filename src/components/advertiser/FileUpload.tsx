"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { IconCheck } from "@/components/ui/icons";

type Props = {
  name: string;
  label: string;
  help?: string;
  userId: string;
  /** Prefixo do arquivo dentro da pasta do usuário */
  kind: string;
  bucket?: string;
  accept?: string;
  maxBytes?: number;
};

/** Envia direto do navegador para a pasta do usuário no Storage e guarda o caminho num campo oculto */
export function FileUpload({ name, label, help, userId, kind, bucket = "verification-docs", accept = "image/jpeg,image/png,image/webp,application/pdf", maxBytes = 10 * 1024 * 1024 }: Props) {
  const [path, setPath] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "uploading" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onChange(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > maxBytes) {
      setError(`Arquivo grande demais (máximo ${Math.round(maxBytes / 1024 / 1024)} MB).`);
      return;
    }
    setStatus("uploading");
    const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
    const target = `${userId}/${kind}-${crypto.randomUUID()}.${ext}`;
    const { error } = await createClient().storage.from(bucket).upload(target, file, { contentType: file.type, upsert: false });
    if (error) {
      setStatus("error");
      setError("Não foi possível enviar o arquivo. Tente de novo.");
      return;
    }
    setPath(target);
    setPreview(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
    setStatus("done");
  }

  return (
    <div>
      <label className="block text-sm font-medium">
        {label}
        <input type="file" accept={accept} onChange={(e) => onChange(e.target.files?.[0])} className="mt-1 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-surface file:px-4 file:py-2 file:font-semibold" data-testid={`upload-${kind}`} />
      </label>
      {help && <p className="mt-1 text-xs text-muted">{help}</p>}
      <input type="hidden" name={name} value={path} />
      <div aria-live="polite" className="mt-1 text-sm">
        {status === "uploading" && <span className="text-muted">Enviando…</span>}
        {status === "done" && (
          <span className="flex items-center gap-2 text-brand-700">
            {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) */}
            {preview && <img src={preview} alt="" className="h-12 w-12 rounded object-cover" />}
            <IconCheck size={16} /> Arquivo enviado
          </span>
        )}
        {error && <span role="alert" className="text-red-700">{error}</span>}
      </div>
    </div>
  );
}
