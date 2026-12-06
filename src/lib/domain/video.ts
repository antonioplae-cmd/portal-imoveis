import { LISTING_RULES } from "@/config/rules";

export const VIDEO_TYPES = ["video/mp4", "video/webm"] as const;

/** Confere tipo e tamanho antes de ler o vídeo. Devolve a mensagem para a pessoa, ou null se está ok. */
export function videoFileProblem(type: string, sizeBytes: number): string | null {
  if (!(VIDEO_TYPES as readonly string[]).includes(type)) return "Use um vídeo MP4 ou WEBM.";
  if (sizeBytes > LISTING_RULES.videoMaxMb * 1024 * 1024) return `O vídeo pode ter até ${LISTING_RULES.videoMaxMb} MB. Grave em resolução menor ou encurte.`;
  return null;
}

/** Confere a duração lida do arquivo (meio segundo de folga para arredondamento do celular). */
export function videoDurationProblem(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return "Não foi possível ler este vídeo. Tente outro arquivo MP4.";
  if (seconds > LISTING_RULES.videoMaxSeconds + 0.5) return `O vídeo tem ${Math.round(seconds)} s. O limite é ${LISTING_RULES.videoMaxSeconds} s.`;
  return null;
}
