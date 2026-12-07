"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/data/auth";
import { normalizeBrPhone, whatsappUrl } from "@/lib/domain/phone";
import { leadConsent } from "@/lib/domain/consents";
import { LEAD_RULES, OTP_RULES } from "@/config/rules";
import { sign, unsign } from "@/lib/server/hash";
import { requestIpHash, requestUserAgent } from "@/lib/server/request";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { OTP_ERROR_MESSAGE, sendOtp, verifyOtp } from "@/lib/otp";
import { sendEmail } from "@/lib/email";
import { notifyWhatsApp } from "@/lib/notify/whatsapp";
import { SITE } from "@/config/site";

const PHONE_COOKIE = "telefone_verificado";

const leadSchema = z.object({
  listingId: z.uuid(),
  name: z.string().trim().min(2, "Informe seu nome").max(80),
  phone: z.string().min(8, "Informe seu celular com DDD"),
  message: z.string().trim().max(1000).optional().default(""),
  consent: z.literal(true, { message: "É preciso autorizar o envio dos seus dados ao anunciante" }),
  source: z.enum(["listing", "vitrine"]).default("listing"),
});
export type LeadInput = z.input<typeof leadSchema>;

export type LeadContact = {
  advertiserName: string;
  phone: string | null;
  whatsapp: string | null;
  isSample: boolean;
  grouped: boolean;
};

export type LeadStepResult =
  | { step: "code"; challengeId: string; phone: string; devCode?: string; channel: string }
  | { step: "done"; contact: LeadContact }
  | { step: "error"; error: string };

type ListingInfo = {
  id: string;
  title: string;
  advertiser_id: string;
  agency_id: string | null;
  advertiser_kind: "broker" | "owner";
  is_sample: boolean;
  advertiserName: string;
  advertiserPhone: string | null;
};

async function listingInfo(id: string): Promise<ListingInfo | null> {
  const db = createAdminClient();
  const { data: l } = await db
    .from("listings")
    .select("id, title, advertiser_id, agency_id, advertiser_kind, is_sample, status")
    .eq("id", id)
    .maybeSingle();
  if (!l || l.status !== "active") return null;
  const [{ data: profile }, { data: broker }, { data: owner }] = await Promise.all([
    db.from("profiles").select("phone, phone_verified_at").eq("id", l.advertiser_id).single(),
    db.from("brokers").select("display_name").eq("profile_id", l.advertiser_id).maybeSingle(),
    db.from("owners").select("display_name").eq("profile_id", l.advertiser_id).maybeSingle(),
  ]);
  return {
    ...l,
    advertiserName: broker?.display_name ?? owner?.display_name ?? "o anunciante",
    advertiserPhone: profile?.phone_verified_at ? profile.phone : null,
  };
}

async function rememberedPhone(): Promise<string | null> {
  return unsign((await cookies()).get(PHONE_COOKIE)?.value, "lead-phone");
}

/** Passo 1: confere os dados; se o telefone já foi confirmado neste navegador, envia direto */
export async function startLead(input: LeadInput): Promise<LeadStepResult> {
  const parsed = leadSchema.safeParse(input);
  if (!parsed.success) return { step: "error", error: parsed.error.issues[0].message };
  const phone = normalizeBrPhone(parsed.data.phone);
  if (!phone) return { step: "error", error: "Celular inválido. Use o formato (11) 98765-4321." };
  const listing = await listingInfo(parsed.data.listingId);
  if (!listing) return { step: "error", error: "Este anúncio não está mais disponível." };

  if ((await rememberedPhone()) === phone) {
    return createLead(listing, { ...parsed.data, phone });
  }
  const res = await sendOtp(phone, "lead", await requestIpHash());
  if (!res.ok) return { step: "error", error: OTP_ERROR_MESSAGE[res.error] };
  return { step: "code", challengeId: res.challengeId, phone, devCode: res.devCode, channel: res.channel };
}

/** Passo 2: confere o código e cria o contato */
export async function confirmLead(input: LeadInput, challengeId: string, code: string): Promise<LeadStepResult> {
  const parsed = leadSchema.safeParse(input);
  if (!parsed.success) return { step: "error", error: parsed.error.issues[0].message };
  const phone = normalizeBrPhone(parsed.data.phone);
  if (!phone) return { step: "error", error: "Celular inválido." };
  const listing = await listingInfo(parsed.data.listingId);
  if (!listing) return { step: "error", error: "Este anúncio não está mais disponível." };

  const res = await verifyOtp(challengeId, phone, "lead", code);
  if (!res.ok) {
    const msg = OTP_ERROR_MESSAGE[res.error];
    return { step: "error", error: res.attemptsLeft ? `${msg} Restam ${res.attemptsLeft} tentativas.` : msg };
  }
  (await cookies()).set(PHONE_COOKIE, sign(phone, "lead-phone"), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: OTP_RULES.rememberDays * 86400,
    path: "/",
  });
  return createLead(listing, { ...parsed.data, phone });
}

async function createLead(
  listing: ListingInfo,
  d: { name: string; phone: string; message: string; source: "listing" | "vitrine" },
): Promise<LeadStepResult> {
  if (!(await withinRateLimit(`lead:phone:${d.phone}`, 86400, LEAD_RULES.maxLeadsPerPhonePerDay))) {
    return { step: "error", error: "Você enviou muitos contatos hoje. Tente de novo amanhã." };
  }
  const db = createAdminClient();
  const user = await getCurrentUser();
  const since = new Date(Date.now() - LEAD_RULES.dedupDays * 86400_000).toISOString();

  // Imobiliária com rodízio: o banco escolhe o corretor que recebe o contato
  let recipient = listing.advertiser_id;
  if (listing.agency_id) {
    const { data: picked } = await db.rpc("pick_lead_recipient", { p_listing: listing.id, p_phone: d.phone });
    if (typeof picked === "string") recipient = picked;
  }

  const [{ data: previous }, { data: brokerPhone }] = await Promise.all([
    db
      .from("leads")
      .select("id")
      .eq("advertiser_id", recipient)
      .eq("buyer_phone_e164", d.phone)
      .is("duplicate_of", null)
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    db.from("profiles").select("id").eq("phone", d.phone).in("role", ["broker", "agency_admin"]).not("phone_verified_at", "is", null).limit(1).maybeSingle(),
  ]);

  const now = new Date().toISOString();
  const { data: lead, error } = await db
    .from("leads")
    .insert({
      listing_id: listing.id,
      advertiser_id: recipient,
      agency_id: listing.agency_id,
      buyer_profile_id: user?.id ?? null,
      buyer_name: d.name,
      buyer_phone_e164: d.phone,
      phone_verified_at: now,
      message: d.message || null,
      duplicate_of: previous?.id ?? null,
      sender_is_broker: !!brokerPhone && brokerPhone.id !== listing.advertiser_id && brokerPhone.id !== recipient,
      source: d.source,
    })
    .select("id")
    .single();
  if (error || !lead) {
    console.error(error);
    return { step: "error", error: "Não foi possível enviar agora. Tente de novo." };
  }

  const consent = leadConsent(listing.advertiserName);
  await Promise.all([
    db.from("consents").insert({
      subject_phone_e164: d.phone,
      profile_id: user?.id ?? null,
      purpose: "contact_by_advertiser",
      text_version: consent.version,
      text_snapshot: consent.text,
      ip_hash: await requestIpHash(),
      user_agent: await requestUserAgent(),
      lead_id: lead.id,
    }),
    db.from("events").insert([
      { listing_id: listing.id, advertiser_id: listing.advertiser_id, type: "contact_click" },
      ...(listing.advertiserPhone && !listing.is_sample ? [{ listing_id: listing.id, advertiser_id: listing.advertiser_id, type: "phone_reveal" as const }] : []),
    ]),
  ]);

  if (!listing.is_sample && !previous) {
    const { data: adv } = await db.auth.admin.getUserById(recipient);
    if (adv.user?.email) {
      await sendEmail({
        to: adv.user.email,
        profileId: recipient,
        template: "new_lead",
        payload: { lead_id: lead.id },
        subject: `Novo contato: ${d.name}`,
        text: `${d.name} quer falar sobre "${listing.title}". O telefone foi confirmado por código.\n\nVeja em ${SITE.url}/painel/leads`,
      });
    }
    await notifyWhatsApp(recipient, "newLead", [d.name, listing.title, `${SITE.url}/painel/leads`], { lead_id: lead.id });
  }

  const showPhone = !listing.is_sample && listing.advertiserPhone;
  return {
    step: "done",
    contact: {
      advertiserName: listing.advertiserName,
      phone: showPhone ? listing.advertiserPhone : null,
      whatsapp: showPhone
        ? whatsappUrl(listing.advertiserPhone!, `Olá, ${listing.advertiserName}! Vi o anúncio "${listing.title}" em ${SITE.name} e gostaria de mais informações.`)
        : null,
      isSample: listing.is_sample,
      grouped: !!previous,
    },
  };
}
