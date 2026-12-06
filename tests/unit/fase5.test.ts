import { describe, expect, it } from "vitest";
import { videoDurationProblem, videoFileProblem } from "@/lib/domain/video";
import { DUPLICATE_REASON_LABEL, MODERATION_RULES, REPORT_REASONS } from "@/lib/domain/moderation";
import { hammingDistance } from "@/lib/domain/dhash";
import { LISTING_RULES } from "@/config/rules";

const MB = 1024 * 1024;

describe("regras do vídeo", () => {
  it("aceita MP4 e WEBM até o limite de tamanho", () => {
    expect(videoFileProblem("video/mp4", 10 * MB)).toBeNull();
    expect(videoFileProblem("video/webm", LISTING_RULES.videoMaxMb * MB)).toBeNull();
    expect(videoFileProblem("video/quicktime", MB)).toMatch(/MP4 ou WEBM/);
    expect(videoFileProblem("video/mp4", LISTING_RULES.videoMaxMb * MB + 1)).toMatch(/50 MB/);
  });

  it("aceita até 60 s, com meio segundo de folga", () => {
    expect(videoDurationProblem(9)).toBeNull();
    expect(videoDurationProblem(60.4)).toBeNull();
    expect(videoDurationProblem(61)).toMatch(/61 s\. O limite é 60 s/);
    expect(videoDurationProblem(NaN)).toMatch(/Não foi possível ler/);
    expect(videoDurationProblem(0)).toMatch(/Não foi possível ler/);
  });
});

describe("moderação", () => {
  it("os motivos de denúncia batem com o enum do banco", () => {
    expect(Object.keys(REPORT_REASONS).sort()).toEqual(["fake", "offensive", "other", "sold", "wrong_photos", "wrong_price"]);
  });

  it("todos os motivos de duplicado têm rótulo", () => {
    for (const r of ["address", "photo", "both"]) expect(DUPLICATE_REASON_LABEL[r]).toBeTruthy();
  });

  it("o limite de fotos parecidas é o mesmo usado no banco (dHash a até 6 bits)", () => {
    expect(MODERATION_RULES.photoHammingMax).toBe(6);
    expect(hammingDistance("f0f0f0f0f0f0f0f0", "f0f0f0f0f0f0f0f3")).toBe(2);
    expect(hammingDistance("0000000000000000", "000000000000007f")).toBeGreaterThan(MODERATION_RULES.photoHammingMax);
  });
});
