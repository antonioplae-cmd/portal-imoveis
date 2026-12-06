import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type EmailMessage = { to: string; subject: string; text: string; template: string; profileId?: string | null; payload?: Record<string, unknown>; /** false: não guarda no histórico (ex.: aviso de conta excluída) */ log?: boolean };

export interface EmailProvider {
  readonly id: string;
  send(message: EmailMessage): Promise<void>;
}

/** Desenvolvimento e versão de teste: escreve no log do servidor (o envio real entra com o Resend) */
class ConsoleEmailProvider implements EmailProvider {
  readonly id = "console";
  async send(m: EmailMessage) {
    console.info(`[e-mail] para ${m.to}: ${m.subject}\n${m.text}`);
  }
}

class ResendEmailProvider implements EmailProvider {
  readonly id = "resend";
  async send(m: EmailMessage) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: m.to, subject: m.subject, text: m.text }),
    });
    if (!res.ok) throw new Error(`Resend respondeu ${res.status}`);
  }
}

function provider(): EmailProvider {
  return process.env.EMAIL_PROVIDER === "resend" && process.env.RESEND_API_KEY
    ? new ResendEmailProvider()
    : new ConsoleEmailProvider();
}

/** Envia e registra em notifications_log. Falha no envio não derruba a ação do usuário. */
export async function sendEmail(m: EmailMessage): Promise<void> {
  let error: string | null = null;
  try {
    await provider().send(m);
  } catch (e) {
    error = (e as Error).message;
    console.error(`[e-mail] falha: ${error}`);
  }
  if (m.log === false) return;
  await createAdminClient().from("notifications_log").insert({
    profile_id: m.profileId ?? null,
    channel: "email",
    template: m.template,
    recipient: m.to,
    payload: { subject: m.subject, ...m.payload },
    error,
  });
}
