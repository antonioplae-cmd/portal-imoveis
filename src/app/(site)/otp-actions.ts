"use server";

import { z } from "zod";
import { otpDelivery, type OtpDelivery } from "@/lib/otp";

/** A tela pergunta se o código já chegou ao WhatsApp. O id do pedido é aleatório e não revela o código. */
export async function checkOtpDelivery(challengeId: string): Promise<OtpDelivery> {
  if (!z.uuid().safeParse(challengeId).success) return { status: "unknown", problem: null };
  return otpDelivery(challengeId);
}
