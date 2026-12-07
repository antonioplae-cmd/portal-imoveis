"use client";

import { useEffect, useState } from "react";
import { checkOtpDelivery } from "@/app/(site)/otp-actions";
import type { OtpDelivery } from "@/lib/otp";

/**
 * Mostra se o código chegou ao WhatsApp (o webhook da Meta atualiza a entrega).
 * Pergunta a cada 3 segundos por até 1 minuto, até a mensagem ser entregue ou falhar.
 */
export function OtpDeliveryHint({ challengeId, channel }: { challengeId: string; channel?: string }) {
  const [delivery, setDelivery] = useState<OtpDelivery | null>(null);
  useEffect(() => {
    if (channel !== "whatsapp") return;
    let stopped = false;
    let tries = 0;
    const tick = async () => {
      if (stopped) return;
      const d = await checkOtpDelivery(challengeId).catch(() => null);
      if (stopped) return;
      if (d) setDelivery(d);
      tries++;
      const final = d && (d.status === "delivered" || d.status === "read" || d.status === "failed");
      if (!final && tries < 20) setTimeout(tick, 3000);
    };
    const first = setTimeout(tick, 1500);
    return () => {
      stopped = true;
      clearTimeout(first);
    };
  }, [challengeId, channel]);

  if (channel !== "whatsapp") return null;
  if (delivery?.status === "failed") {
    return (
      <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" data-testid="otp-delivery">
        {delivery.problem ?? "O WhatsApp não entregou o código."} Corrija o número ou tente de novo.
      </p>
    );
  }
  const done = delivery?.status === "delivered" || delivery?.status === "read";
  return (
    <p className="text-xs text-muted" aria-live="polite" data-testid="otp-delivery">
      {done ? "Código entregue no seu WhatsApp." : "O código chega pelo WhatsApp, de uma conta comercial verificada. Confira as conversas."}
    </p>
  );
}
