/**
 * Gera os vídeos ILUSTRATIVOS do feed de exemplo (só para desenvolvimento; precisa do ffmpeg).
 * Cada vídeo é um passeio vertical (720x1280, 9 s) por três imagens ilustrativas, com a marca
 * "VÍDEO ILUSTRATIVO · EXEMPLO". Os arquivos gerados ficam no repositório e o seed só os envia.
 *
 *   npx tsx scripts/make-sample-videos.ts
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { renderWebp, type Template } from "./sample-images";

const OUT = join(__dirname, "sample-videos");
const TOURS: Template[][] = [
  ["facade", "living", "kitchen"],
  ["house", "living", "bedroom"],
  ["facade", "kitchen", "bedroom"],
  ["house", "bedroom", "living"],
];
const W = 720;
const H = 1280;

const label = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect x="24" y="220" rx="10" width="480" height="48" fill="rgba(0,0,0,0.55)"/>
  <text x="44" y="252" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" font-weight="700" fill="#fff" letter-spacing="1">VÍDEO ILUSTRATIVO · EXEMPLO</text>
</svg>`);

async function frame(t: Template, palette: number, file: string) {
  // Imagem 1200x800 ampliada para preencher a tela vertical (com folga para o movimento)
  const img = await sharp(await renderWebp(t, palette)).resize({ height: H + 160 }).png().toBuffer();
  writeFileSync(file, img);
}

async function main() {
  const tmp = mkdtempSync(join(tmpdir(), "videos-"));
  try {
    writeFileSync(join(tmp, "label.png"), await sharp(label).png().toBuffer());
    for (const [i, tour] of TOURS.entries()) {
      const inputs: string[] = [];
      for (const [j, t] of tour.entries()) {
        const f = join(tmp, `t${i}-${j}.png`);
        await frame(t, (i + j) % 6, f);
        inputs.push("-loop", "1", "-t", "3.4", "-i", f);
      }
      // Cada imagem desliza na horizontal; transição suave entre elas
      const pans = tour
        .map((_, j) => `[${j}:v]scale=-2:${H + 160},crop=${W}:${H}:'(in_w-${W})*t/3.4':160,setsar=1,fps=30,format=yuv420p[v${j}]`)
        .join(";");
      const filter = `${pans};[v0][v1]xfade=transition=fade:duration=0.6:offset=2.8[x1];[x1][v2]xfade=transition=fade:duration=0.6:offset=5.6[x2];[x2][3:v]overlay=0:0,format=yuv420p[out]`;
      const mp4 = join(OUT, `tour-${i + 1}.mp4`);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-i", join(tmp, "label.png"), "-filter_complex", filter, "-map", "[out]", "-t", "9", "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-movflags", "+faststart", "-an", mp4]);
      // Capa: primeiro quadro
      const poster = join(tmp, `p${i}.png`);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-frames:v", "1", poster]);
      await sharp(poster).webp({ quality: 70 }).toFile(join(OUT, `tour-${i + 1}.webp`));
      console.log(`tour-${i + 1}.mp4`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

main();
