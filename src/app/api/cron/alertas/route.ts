import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/server/hash";
import { runAlerts } from "@/lib/alerts/run";

/**
 * Job de alertas. Diário pela Vercel (/api/cron/alertas) e, para o aviso imediato dos planos
 * Investidor e Profissional, a cada 5 minutos pelo pg_cron do Supabase
 * (/api/cron/alertas?frequencia=imediata). Veja o README.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const frequency = request.nextUrl.searchParams.get("frequencia") === "imediata" ? "immediate" : "daily";
  try {
    return NextResponse.json({ frequency, ...(await runAlerts(frequency)) });
  } catch (err) {
    console.error("[cron alertas]", err);
    return NextResponse.json({ error: "falha ao enviar alertas" }, { status: 500 });
  }
}
