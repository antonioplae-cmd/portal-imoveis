import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

/** Link de confirmação de e-mail (e de recuperação de senha) enviado pelo Supabase Auth */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const supabase = await createClient();

  let ok = false;
  if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  } else if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  }
  // Destino interno pedido no link (ex.: /conta/senha na recuperação de senha)
  const next = searchParams.get("next");
  const safe = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : null;
  const target = ok ? (safe ?? (type === "recovery" ? "/conta/senha" : "/conta?bemvindo=1")) : "/entrar?erro=link";
  return NextResponse.redirect(new URL(target, request.url));
}
