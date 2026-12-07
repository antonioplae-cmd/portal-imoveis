import { setWhatsAppAlerts } from "@/app/(site)/painel/cadastro/actions";
import { whatsAppAlertsAvailable, whatsAppAlertsPhone } from "@/lib/notify/whatsapp";
import { isWhatsAppSimulated } from "@/lib/whatsapp/client";
import { WHATSAPP_CONSENT } from "@/config/whatsapp";
import { formatPhone } from "@/lib/domain/phone";

const STATUS: Record<string, { role: "status" | "alert"; text: string }> = {
  ligados: { role: "status", text: "Avisos pelo WhatsApp ligados." },
  desligados: { role: "status", text: "Avisos pelo WhatsApp desligados." },
  "sem-celular": { role: "alert", text: "Confirme o seu celular por código antes de ligar os avisos." },
};

/** Opt-in dos avisos pelo WhatsApp no "Meu cadastro" do anunciante */
export async function WhatsAppAlerts({ profileId, verifiedPhone, status }: { profileId: string; verifiedPhone: string | null; status?: string }) {
  if (!whatsAppAlertsAvailable()) return null;
  const active = await whatsAppAlertsPhone(profileId);
  const msg = status ? STATUS[status] : undefined;
  return (
    <section id="avisos" className="mt-10 scroll-mt-24" aria-labelledby="avisos-titulo">
      <h2 id="avisos-titulo" className="text-lg font-semibold">Avisos pelo WhatsApp</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Além do e-mail, receba no WhatsApp os contatos novos, os pedidos de visita e o aviso de anúncio perto de sair do ar. Só com a sua autorização; para parar, desligue aqui ou responda SAIR.
      </p>
      {msg && <p role={msg.role} className={`mt-4 rounded-lg px-4 py-3 text-sm ${msg.role === "alert" ? "bg-red-50 text-red-800" : "bg-brand-50 text-brand-900"}`}>{msg.text}</p>}
      <form action={setWhatsAppAlerts} className="mt-4 rounded-xl border border-line p-5" aria-label="Avisos pelo WhatsApp">
        {active ? (
          <>
            <p className="text-sm" data-testid="whatsapp-alerts-status">Ligados para <strong>{formatPhone(active)}</strong>.</p>
            <input type="hidden" name="ligar" value="0" />
            <button className="mt-3 rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-surface">Desligar avisos</button>
          </>
        ) : verifiedPhone ? (
          <>
            <p className="text-sm text-muted" data-testid="whatsapp-alerts-status">Desligados.</p>
            <p className="mt-2 text-sm">{WHATSAPP_CONSENT.text(formatPhone(verifiedPhone))}</p>
            <input type="hidden" name="ligar" value="1" />
            <button className="mt-3 rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white">Ligar avisos pelo WhatsApp</button>
          </>
        ) : (
          <p className="text-sm text-muted" data-testid="whatsapp-alerts-status">Confirme o seu celular acima para ligar os avisos.</p>
        )}
        {isWhatsAppSimulated() && <p className="mt-3 text-xs text-muted">Versão de teste: as mensagens são simuladas e aparecem só no registro do servidor.</p>}
      </form>
    </section>
  );
}
