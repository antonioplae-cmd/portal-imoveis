import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/data/auth";
import { exportAccountData } from "@/lib/server/account";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { SITE } from "@/config/site";

/** Download dos dados da pessoa em JSON (LGPD, art. 18: acesso e portabilidade) */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Faça login." }, { status: 401 });
  if (!(await withinRateLimit(`export:${user.id}`, 86400, 10))) {
    return NextResponse.json({ error: "Limite de 10 downloads por dia." }, { status: 429 });
  }
  const data = await exportAccountData(user.id);
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${SITE.name.toLowerCase()}-meus-dados-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
