import type { NextConfig } from "next";
import { STATIC_SECURITY_HEADERS } from "./src/lib/security/headers";

const supabaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321");
const isLocalSupabase = ["127.0.0.1", "localhost"].includes(supabaseUrl.hostname);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: STATIC_SECURITY_HEADERS }];
  },
  images: {
    remotePatterns: [
      {
        protocol: supabaseUrl.protocol.replace(":", "") as "http" | "https",
        hostname: supabaseUrl.hostname,
        port: supabaseUrl.port,
        pathname: "/storage/v1/object/public/**",
      },
    ],
    // Só para o Supabase local (Docker) no desenvolvimento
    dangerouslyAllowLocalIP: isLocalSupabase,
    // As fotos já chegam em WEBP, no máximo 1920 px. Uma só variante de formato e de qualidade,
    // e poucos tamanhos: menos conversões cobradas pela Vercel e mais acertos no cache.
    formats: ["image/webp"],
    qualities: [75],
    deviceSizes: [640, 828, 1080, 1280, 1920],
    imageSizes: [48, 96, 256, 384],
    // O caminho de cada foto tem um id único e nunca é reaproveitado: pode ficar 31 dias no cache
    minimumCacheTTL: 2678400,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
