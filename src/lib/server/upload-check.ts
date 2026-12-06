import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sniffFileType, type FileKind } from "@/lib/domain/file-type";

/**
 * Confere o conteúdo real de arquivos já enviados ao Storage (o bucket só confere o tipo
 * declarado pelo navegador). Lê só os primeiros bytes. Arquivo inválido é apagado.
 * true = todos válidos.
 */
export async function verifyStoredFiles(bucket: string, paths: string[], allowed: FileKind[]): Promise<boolean> {
  if (paths.length === 0) return true;
  const admin = createAdminClient();
  const results = await Promise.all(
    paths.map(async (path) => {
      const { data } = await admin.storage.from(bucket).createSignedUrl(path, 60);
      if (!data?.signedUrl) return { path, ok: false };
      try {
        const res = await fetch(data.signedUrl, { headers: { Range: "bytes=0-31" }, cache: "no-store" });
        if (!res.ok || !res.body) return { path, ok: false };
        let head: Uint8Array | undefined;
        if (res.status === 206) {
          // Resposta parcial: só os 32 bytes pedidos
          head = new Uint8Array(await res.arrayBuffer());
        } else {
          // Servidor ignorou o Range: lê o primeiro pedaço e larga o resto.
          // Sem await no cancel: o fetch do Next duplica o corpo (tee) e o cancel só termina quando as duas cópias acabam.
          const reader = res.body.getReader();
          head = (await reader.read()).value;
          void reader.cancel().catch(() => {});
        }
        const kind = head ? sniffFileType(head.slice(0, 32)) : null;
        return { path, ok: !!kind && allowed.includes(kind) };
      } catch {
        return { path, ok: false };
      }
    }),
  );
  const bad = results.filter((r) => !r.ok).map((r) => r.path);
  if (bad.length) {
    console.warn("[upload] arquivo recusado pelo conteúdo", bucket, bad.length);
    await admin.storage.from(bucket).remove(bad);
  }
  return bad.length === 0;
}
