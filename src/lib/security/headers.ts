/**
 * Cabeçalhos de segurança. A política de conteúdo (CSP) usa um nonce novo a cada requisição:
 * só rodam os scripts que o próprio Next.js marca com ele (e os que eles carregam).
 */

export function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    // Servidores de mapa com subdomínio variável ({s}.tile...) viram curinga: https://*.tile...
    const origin = new URL(url.replace(/\{[a-z]\}/g, "x")).origin;
    return /:\/\/\{[a-z]\}\./.test(url) ? origin.replace("://x.", "://*.") : origin;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy(nonce: string, dev = process.env.NODE_ENV === "development"): string {
  const supabase = originOf(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const tiles = originOf(process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png");
  const supabaseWs = supabase?.replace(/^http/, "ws");
  const list = (...items: (string | null | undefined | false)[]) => items.filter(Boolean).join(" ");

  return [
    "default-src 'self'",
    // 'strict-dynamic': scripts carregados por um script com nonce também valem; os navegadores antigos usam 'self'
    `script-src ${list("'self'", `'nonce-${nonce}'`, "'strict-dynamic'", dev && "'unsafe-eval'")}`,
    // Estilos inline: React (style={...}) e Leaflet. Risco baixo, sem execução de código.
    "style-src 'self' 'unsafe-inline'",
    `img-src ${list("'self'", "data:", "blob:", supabase, tiles)}`,
    `media-src ${list("'self'", "blob:", supabase)}`,
    "font-src 'self'",
    `connect-src ${list("'self'", supabase, supabaseWs, "https://viacep.com.br", dev && "ws:")}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    !dev && "upgrade-insecure-requests",
  ]
    .filter(Boolean)
    .join("; ");
}

/** Cabeçalhos fixos (vão no next.config para todas as respostas) */
export const STATIC_SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // O site não usa câmera, microfone nem localização pelo navegador (a selfie é um arquivo enviado)
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];
