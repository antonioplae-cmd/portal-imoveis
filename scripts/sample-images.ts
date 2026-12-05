/**
 * Gera fotos ILUSTRATIVAS para os dados de exemplo (sem imagens de terceiros).
 * Cada imagem traz a marca "IMAGEM ILUSTRATIVA · EXEMPLO".
 */
import sharp from "sharp";

type Palette = { wall: string; wall2: string; floor: string; floor2: string; accent: string; accent2: string; sky1: string; sky2: string };

export const PALETTES: Palette[] = [
  { wall: "#efe8dd", wall2: "#e2d8c8", floor: "#b98a5e", floor2: "#a77a50", accent: "#2f5d62", accent2: "#d9a441", sky1: "#9fd3f2", sky2: "#e6f4fb" },
  { wall: "#e9eef0", wall2: "#d6dee2", floor: "#c9b49a", floor2: "#b9a286", accent: "#3a4a6b", accent2: "#c8553d", sky1: "#f6c89f", sky2: "#fbe8d6" },
  { wall: "#f3efe9", wall2: "#e6ddd0", floor: "#8f6b4a", floor2: "#7d5c3e", accent: "#5b7553", accent2: "#e0b04b", sky1: "#8ec5e8", sky2: "#d8eef9" },
  { wall: "#eae6f0", wall2: "#d9d2e3", floor: "#d2c2ad", floor2: "#c2b099", accent: "#6b4e71", accent2: "#3d8b8b", sky1: "#a9d6e5", sky2: "#eef8fb" },
  { wall: "#f1ede4", wall2: "#e4dccd", floor: "#a0825f", floor2: "#8e7150", accent: "#1f4e5f", accent2: "#f2a65a", sky1: "#bfe0f5", sky2: "#f2f9fd" },
  { wall: "#e7ece6", wall2: "#d4ddd2", floor: "#bfa58a", floor2: "#ad9277", accent: "#7a4b3a", accent2: "#4f7cac", sky1: "#ffd3a5", sky2: "#fdeedf" },
];

const W = 1200;
const H = 800;

function stamp(): string {
  return `<g>
    <rect x="24" y="${H - 64}" rx="8" width="440" height="40" fill="rgba(0,0,0,0.55)"/>
    <text x="40" y="${H - 37}" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="700" fill="#fff" letter-spacing="1">IMAGEM ILUSTRATIVA · EXEMPLO</text>
  </g>`;
}

function floorBoards(p: Palette, y: number): string {
  let s = `<rect x="0" y="${y}" width="${W}" height="${H - y}" fill="${p.floor}"/>`;
  for (let i = 0; i < 14; i++) {
    const x = i * 100 - 50;
    s += `<polygon points="${x},${H} ${x + 100},${H} ${W / 2 + (x + 100 - W / 2) * 0.55},${y} ${W / 2 + (x - W / 2) * 0.55},${y}" fill="${i % 2 ? p.floor2 : p.floor}" opacity="0.6"/>`;
  }
  return s;
}

function windowView(p: Palette, x: number, y: number, w: number, h: number): string {
  let s = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky1}"/><stop offset="1" stop-color="${p.sky2}"/></linearGradient></defs>`;
  s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#sky)"/>`;
  // silhuetas de prédios
  const heights = [0.45, 0.62, 0.38, 0.7, 0.5, 0.58, 0.42];
  const bw = w / heights.length;
  heights.forEach((hh, i) => {
    s += `<rect x="${x + i * bw}" y="${y + h * (1 - hh)}" width="${bw - 4}" height="${h * hh}" fill="${p.accent}" opacity="${0.25 + (i % 3) * 0.08}"/>`;
  });
  s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#fff" stroke-width="14"/>`;
  s += `<line x1="${x + w / 2}" y1="${y}" x2="${x + w / 2}" y2="${y + h}" stroke="#fff" stroke-width="10"/>`;
  return s;
}

function plant(x: number, y: number, p: Palette): string {
  return `<rect x="${x - 28}" y="${y - 70}" width="56" height="70" rx="6" fill="${p.accent2}"/>
    <ellipse cx="${x}" cy="${y - 120}" rx="40" ry="60" fill="#4f7d4a"/>
    <ellipse cx="${x - 30}" cy="${y - 100}" rx="26" ry="44" fill="#5f9158"/>
    <ellipse cx="${x + 30}" cy="${y - 105}" rx="24" ry="40" fill="#46703f"/>`;
}

function livingRoom(p: Palette): string {
  const fy = 560;
  return `<rect width="${W}" height="${fy}" fill="${p.wall}"/>
    ${floorBoards(p, fy)}
    ${windowView(p, 640, 110, 420, 330)}
    <rect x="80" y="160" width="220" height="150" fill="${p.accent2}" opacity="0.85"/>
    <rect x="100" y="180" width="180" height="110" fill="${p.wall2}"/>
    <ellipse cx="560" cy="700" rx="360" ry="60" fill="${p.accent}" opacity="0.25"/>
    <rect x="160" y="430" width="520" height="150" rx="24" fill="${p.accent}"/>
    <rect x="140" y="400" width="80" height="190" rx="20" fill="${p.accent}"/>
    <rect x="620" y="400" width="80" height="190" rx="20" fill="${p.accent}"/>
    <rect x="220" y="400" width="400" height="90" rx="18" fill="${p.accent}" opacity="0.85"/>
    <rect x="250" y="420" width="90" height="60" rx="12" fill="${p.accent2}"/>
    <rect x="480" y="420" width="90" height="60" rx="12" fill="${p.wall2}"/>
    <rect x="460" y="620" width="240" height="20" rx="6" fill="#5a4636"/>
    <rect x="480" y="640" width="12" height="50" fill="#5a4636"/><rect x="668" y="640" width="12" height="50" fill="#5a4636"/>
    ${plant(1110, 600, p)}
    <line x1="900" y1="0" x2="900" y2="90" stroke="#333" stroke-width="3"/>
    <path d="M860 90 L940 90 L920 130 L880 130 Z" fill="${p.accent2}"/>`;
}

function bedroom(p: Palette): string {
  const fy = 580;
  return `<rect width="${W}" height="${fy}" fill="${p.wall2}"/>
    ${floorBoards(p, fy)}
    ${windowView(p, 80, 120, 300, 300)}
    <rect x="480" y="220" width="560" height="200" rx="16" fill="${p.accent}"/>
    <rect x="440" y="400" width="640" height="240" rx="20" fill="#fbfaf7"/>
    <rect x="440" y="520" width="640" height="120" rx="20" fill="${p.accent2}" opacity="0.9"/>
    <rect x="500" y="350" width="220" height="80" rx="20" fill="#fff"/>
    <rect x="800" y="350" width="220" height="80" rx="20" fill="#fff"/>
    <rect x="1100" y="450" width="80" height="130" rx="8" fill="#6d5442"/>
    <circle cx="1140" cy="410" r="30" fill="${p.accent2}"/>
    <rect x="1136" y="410" width="8" height="40" fill="#444"/>
    <ellipse cx="760" cy="720" rx="380" ry="50" fill="${p.accent}" opacity="0.2"/>`;
}

function kitchen(p: Palette): string {
  const fy = 600;
  let cabinets = "";
  for (let i = 0; i < 6; i++) {
    cabinets += `<rect x="${120 + i * 160}" y="110" width="150" height="160" rx="6" fill="${p.wall}" stroke="${p.wall2}" stroke-width="4"/>
      <rect x="${185 + i * 160}" y="240" width="20" height="6" rx="3" fill="#777"/>`;
  }
  let lower = "";
  for (let i = 0; i < 6; i++) {
    lower += `<rect x="${120 + i * 160}" y="430" width="150" height="170" rx="6" fill="${p.accent}"/>
      <rect x="${185 + i * 160}" y="450" width="20" height="6" rx="3" fill="#ddd"/>`;
  }
  return `<rect width="${W}" height="${fy}" fill="${p.wall2}"/>
    ${floorBoards(p, fy)}
    ${cabinets}
    <rect x="100" y="290" width="1000" height="120" fill="#ffffff" opacity="0.7"/>
    ${lower}
    <rect x="100" y="400" width="1000" height="34" fill="#d9d4cc"/>
    <rect x="560" y="300" width="160" height="100" rx="6" fill="#333" opacity="0.85"/>
    <circle cx="300" cy="360" r="26" fill="${p.accent2}"/>
    <rect x="900" y="330" width="40" height="70" rx="6" fill="${p.accent2}"/>
    <ellipse cx="600" cy="740" rx="420" ry="40" fill="#000" opacity="0.08"/>`;
}

function facade(p: Palette, floors: number): string {
  const groundY = 690;
  const bx = 330;
  const bw = 540;
  const floorH = Math.min(70, 560 / floors);
  const top = groundY - floors * floorH;
  let s = `<defs><linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky1}"/><stop offset="1" stop-color="${p.sky2}"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#sky2)"/>
    <rect x="0" y="${groundY}" width="${W}" height="${H - groundY}" fill="#8a8f86"/>
    <rect x="0" y="${groundY + 30}" width="${W}" height="80" fill="#5e625c"/>
    <rect x="${bx}" y="${top}" width="${bw}" height="${groundY - top}" fill="${p.wall}"/>
    <rect x="${bx}" y="${top}" width="${bw}" height="16" fill="${p.accent}"/>`;
  for (let f = 0; f < floors; f++) {
    const y = top + 26 + f * floorH;
    for (let c = 0; c < 5; c++) {
      s += `<rect x="${bx + 30 + c * 100}" y="${y}" width="70" height="${floorH - 30}" fill="${p.sky1}" stroke="${p.accent}" stroke-width="3" opacity="0.9"/>`;
    }
    s += `<rect x="${bx - 10}" y="${y + floorH - 26}" width="${bw + 20}" height="6" fill="${p.accent}" opacity="0.7"/>`;
  }
  s += `<rect x="${bx + bw / 2 - 50}" y="${groundY - 110}" width="100" height="110" fill="${p.accent}"/>`;
  // árvores
  for (const tx of [130, 1060]) {
    s += `<rect x="${tx - 10}" y="${groundY - 120}" width="20" height="120" fill="#6b4f3a"/>
      <circle cx="${tx}" cy="${groundY - 160}" r="80" fill="#5c8a52"/>
      <circle cx="${tx - 50}" cy="${groundY - 130}" r="50" fill="#4e7a45"/>`;
  }
  return s;
}

function house(p: Palette): string {
  const groundY = 650;
  return `<defs><linearGradient id="sky3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky1}"/><stop offset="1" stop-color="${p.sky2}"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#sky3)"/>
    <rect x="0" y="${groundY}" width="${W}" height="${H - groundY}" fill="#7fa36b"/>
    <rect x="0" y="${groundY + 60}" width="${W}" height="90" fill="#b9b2a5"/>
    <polygon points="260,330 600,140 940,330" fill="${p.accent}"/>
    <rect x="300" y="330" width="600" height="320" fill="${p.wall}"/>
    <rect x="360" y="400" width="150" height="120" fill="${p.sky1}" stroke="#fff" stroke-width="8"/>
    <rect x="690" y="400" width="150" height="120" fill="${p.sky1}" stroke="#fff" stroke-width="8"/>
    <rect x="550" y="470" width="100" height="180" fill="${p.accent2}"/>
    <circle cx="632" cy="565" r="6" fill="#333"/>
    <rect x="980" y="560" width="120" height="90" rx="10" fill="#4e7a45"/>
    <rect x="100" y="570" width="140" height="80" rx="10" fill="#5c8a52"/>`;
}

export const TEMPLATES = ["living", "bedroom", "kitchen", "facade", "house"] as const;
export type Template = (typeof TEMPLATES)[number];

export function svgFor(template: Template, paletteIndex: number): string {
  const p = PALETTES[paletteIndex % PALETTES.length];
  let body: string;
  switch (template) {
    case "living": body = livingRoom(p); break;
    case "bedroom": body = bedroom(p); break;
    case "kitchen": body = kitchen(p); break;
    case "facade": body = facade(p, 6 + (paletteIndex % 4) * 2); break;
    case "house": body = house(p); break;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}${stamp()}</svg>`;
}

export async function renderWebp(template: Template, paletteIndex: number): Promise<Buffer> {
  return sharp(Buffer.from(svgFor(template, paletteIndex))).webp({ quality: 80 }).toBuffer();
}
