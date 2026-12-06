/**
 * Tipo real do arquivo pelos primeiros bytes (assinatura), sem confiar na extensão nem no
 * tipo declarado pelo navegador.
 */
export type FileKind = "jpeg" | "png" | "webp" | "mp4" | "webm" | "pdf";

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to));

export function sniffFileType(bytes: Uint8Array): FileKind | null {
  if (bytes.length < 12) return null;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "webp";
  if (ascii(bytes, 4, 8) === "ftyp") return "mp4"; // MP4 e MOV/HEVC de celular compartilham a caixa ftyp
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return "webm";
  if (ascii(bytes, 0, 5) === "%PDF-") return "pdf";
  return null;
}

export const IMAGE_KINDS: FileKind[] = ["jpeg", "png", "webp"];
export const VIDEO_KINDS: FileKind[] = ["mp4", "webm"];
export const DOCUMENT_KINDS: FileKind[] = ["jpeg", "png", "webp", "pdf"];
