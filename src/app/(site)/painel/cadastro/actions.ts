"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { getAdvertiser } from "@/lib/data/advertiser";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyStoredFiles } from "@/lib/server/upload-check";
import { DOCUMENT_KINDS, IMAGE_KINDS } from "@/lib/domain/file-type";
import { createClient } from "@/lib/supabase/server";
import { parseBrokerContact } from "@/lib/domain/broker-contact";
import { formatPhone, normalizeBrPhone } from "@/lib/domain/phone";
import { WHATSAPP_CONSENT } from "@/config/whatsapp";
import { isUf, normalizeCreci } from "@/lib/domain/creci";
import { isValidCpf, normalizeCpf } from "@/lib/domain/cpf";
import { slugify } from "@/lib/format";
import { hashCpf } from "@/lib/server/hash";
import { requestIpHash, requestUserAgent } from "@/lib/server/request";
import { OTP_ERROR_MESSAGE, sendOtp, verifyOtp } from "@/lib/otp";
import { getCreciVerifier } from "@/lib/creci/verifier";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";
import { CRECI_DECLARATION, OWNERSHIP_DECLARATION } from "@/lib/domain/consents";

export type FormState = { error?: string; fields?: Record<string, string> };

// ---------------------------------------------------------------------
// Telefone do anunciante (confirmado por código)
// ---------------------------------------------------------------------
export type PhoneCodeResult = { ok: true; challengeId: string; phone: string; devCode?: string; channel: string } | { ok: false; error: string };

export async function sendPhoneCode(rawPhone: string): Promise<PhoneCodeResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Faça login de novo." };
  const phone = normalizeBrPhone(rawPhone);
  if (!phone) return { ok: false, error: "Informe um celular com DDD, por exemplo (11) 98765-4321." };
  const res = await sendOtp(phone, "profile", await requestIpHash());
  if (!res.ok) return { ok: false, error: OTP_ERROR_MESSAGE[res.error] };
  return { ok: true, challengeId: res.challengeId, phone, devCode: res.devCode, channel: res.channel };
}

export async function confirmPhoneCode(challengeId: string, phone: string, code: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Faça login de novo." };
  const res = await verifyOtp(challengeId, phone, "profile", code);
  if (!res.ok) {
    const msg = OTP_ERROR_MESSAGE[res.error];
    return { ok: false, error: res.attemptsLeft ? `${msg} Restam ${res.attemptsLeft} tentativas.` : msg };
  }
  await createAdminClient().from("profiles").update({ phone, phone_verified_at: new Date().toISOString() }).eq("id", user.id);
  revalidatePath("/painel", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------------
// Corretor
// ---------------------------------------------------------------------
const brokerSchema = z.object({
  displayName: z.string().trim().min(3, "Informe o nome que aparece nos anúncios").max(80),
  creci: z.string().trim().min(1, "Informe o número do CRECI"),
  uf: z.string().refine(isUf, "Escolha o estado do CRECI"),
  cityId: z.uuid("Escolha a cidade onde você atua"),
  documentPath: z.string().min(1, "Envie a foto da carteira do CRECI"),
  selfiePath: z.string().min(1, "Envie uma selfie segurando a carteira do CRECI"),
  declaration: z.literal("on", { message: "Confirme a declaração para continuar" }),
});

async function objectExists(path: string): Promise<boolean> {
  const i = path.lastIndexOf("/");
  const { data } = await createAdminClient().storage.from("verification-docs").list(path.slice(0, i), { search: path.slice(i + 1) });
  return !!data?.some((o) => o.name === path.slice(i + 1));
}

async function uniqueBrokerSlug(name: string): Promise<string> {
  const base = slugify(name).slice(0, 50) || "corretor";
  const { data } = await createAdminClient().from("brokers").select("slug").like("slug", `${base}%`);
  const taken = new Set((data ?? []).map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

export async function submitBroker(_: FormState, formData: FormData): Promise<FormState> {
  const adv = await getAdvertiser();
  if (!adv) redirect("/entrar?voltar=/painel/cadastro");
  const raw = Object.fromEntries(["displayName", "creci", "uf", "cityId", "documentPath", "selfiePath", "declaration"].map((k) => [k, formData.get(k) ?? undefined]));
  const fields = { displayName: String(raw.displayName ?? ""), creci: String(raw.creci ?? ""), uf: String(raw.uf ?? ""), cityId: String(raw.cityId ?? "") };
  const parsed = brokerSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const d = parsed.data;

  if (adv.owner) return { error: "Esta conta já está cadastrada como proprietário. Use outra conta para anunciar como corretor.", fields };
  if (adv.broker && adv.broker.creci_status !== "rejected") return { error: "Seu cadastro de corretor já foi enviado.", fields };
  if (!adv.profile.phone_verified_at) return { error: "Confirme seu celular antes de enviar.", fields };

  const creci = normalizeCreci(d.creci);
  if (!creci) return { error: "Número de CRECI inválido. Use só os números da inscrição de pessoa física (ex.: 123456 ou 123456-F).", fields };
  const prefix = `${adv.user.id}/`;
  if (!d.documentPath.startsWith(prefix) || !d.selfiePath.startsWith(prefix)) return { error: "Envie os arquivos de novo.", fields };
  if (!(await objectExists(d.documentPath)) || !(await objectExists(d.selfiePath))) return { error: "Não encontramos os arquivos enviados. Envie de novo.", fields };
  const [docOk, selfieOk] = await Promise.all([
    verifyStoredFiles("verification-docs", [d.documentPath], DOCUMENT_KINDS),
    verifyStoredFiles("verification-docs", [d.selfiePath], IMAGE_KINDS),
  ]);
  if (!docOk || !selfieOk) return { error: "Algum arquivo não é uma imagem ou PDF válido. Envie de novo.", fields };

  const db = createAdminClient();
  const { data: dup } = await db.from("brokers").select("profile_id").eq("creci", creci).eq("creci_uf", d.uf).neq("profile_id", adv.user.id).maybeSingle();
  if (dup) return { error: "Este CRECI já está cadastrado em outra conta. Se ele é seu, fale com o suporte para contestar.", fields };

  const check = await getCreciVerifier().check({ creci, uf: d.uf, name: d.displayName });
  const now = new Date().toISOString();
  const record = {
    display_name: d.displayName,
    creci,
    creci_uf: d.uf,
    city_id: d.cityId,
    creci_document_path: d.documentPath,
    selfie_path: d.selfiePath,
    creci_submitted_at: now,
    creci_check: check,
    creci_status: "pending" as const,
    creci_rejection_reason: null,
  };
  const { error } = adv.broker
    ? await db.from("brokers").update(record).eq("profile_id", adv.user.id)
    : await db.from("brokers").insert({ ...record, profile_id: adv.user.id, slug: await uniqueBrokerSlug(d.displayName) });
  if (error) {
    console.error(error);
    return { error: "Não foi possível salvar agora. Tente de novo.", fields };
  }
  await db.from("profiles").update({ role: adv.user.role === "admin" ? "admin" : "broker", city_id: d.cityId }).eq("id", adv.user.id);
  await db.from("consents").insert({
    profile_id: adv.user.id,
    subject_phone_e164: adv.profile.phone,
    purpose: "creci_declaration",
    text_version: CRECI_DECLARATION.version,
    text_snapshot: CRECI_DECLARATION.text,
    ip_hash: await requestIpHash(),
    user_agent: await requestUserAgent(),
  });
  await db.from("audit_log").insert({ actor_id: adv.user.id, action: "creci_submitted", target_table: "brokers", target_id: adv.user.id, details: { creci, uf: d.uf, check } });

  for (const to of (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean)) {
    await sendEmail({
      to,
      template: "admin_creci_pending",
      subject: `CRECI para verificar: ${d.displayName} (${creci}-${d.uf})`,
      text: `Um novo corretor enviou o cadastro.\n\nConferir em ${SITE.url}/admin/creci`,
    });
  }
  revalidatePath("/painel", "layout");
  redirect("/painel?cadastro=enviado");
}

// ---------------------------------------------------------------------
// Proprietário
// ---------------------------------------------------------------------
const ownerSchema = z.object({
  displayName: z.string().trim().min(3, "Informe seu nome").max(80),
  cpf: z.string().refine(isValidCpf, "CPF inválido. Confira os números."),
  cityId: z.uuid("Escolha a cidade do imóvel"),
  declaration: z.literal("on", { message: "Confirme a declaração de propriedade" }),
});

export async function submitOwner(_: FormState, formData: FormData): Promise<FormState> {
  const adv = await getAdvertiser();
  if (!adv) redirect("/entrar?voltar=/painel/cadastro");
  const raw = Object.fromEntries(["displayName", "cpf", "cityId", "declaration"].map((k) => [k, formData.get(k) ?? undefined]));
  const fields = { displayName: String(raw.displayName ?? ""), cpf: String(raw.cpf ?? ""), cityId: String(raw.cityId ?? "") };
  const parsed = ownerSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const d = parsed.data;

  if (adv.broker) return { error: "Esta conta já está cadastrada como corretor.", fields };
  if (adv.owner) return { error: "Seu cadastro de proprietário já existe.", fields };
  if (!adv.profile.phone_verified_at) return { error: "Confirme seu celular antes de enviar.", fields };

  const db = createAdminClient();
  const cpfHash = hashCpf(normalizeCpf(d.cpf));
  const { data: dup } = await db.from("owners").select("profile_id").eq("cpf_hash", cpfHash).maybeSingle();
  if (dup) return { error: "Este CPF já tem um cadastro de proprietário. Entre com a conta original ou fale com o suporte.", fields };

  const now = new Date().toISOString();
  const { error } = await db.from("owners").insert({
    profile_id: adv.user.id,
    display_name: d.displayName,
    cpf_hash: cpfHash,
    ownership_declared_at: now,
  });
  if (error) {
    console.error(error);
    return { error: "Não foi possível salvar agora. Tente de novo.", fields };
  }
  await db.from("profiles").update({ role: adv.user.role === "admin" ? "admin" : "owner", city_id: d.cityId }).eq("id", adv.user.id);
  await db.from("consents").insert({
    profile_id: adv.user.id,
    subject_phone_e164: adv.profile.phone,
    purpose: "ownership_declaration",
    text_version: OWNERSHIP_DECLARATION.version,
    text_snapshot: OWNERSHIP_DECLARATION.text,
    ip_hash: await requestIpHash(),
    user_agent: await requestUserAgent(),
  });

  revalidatePath("/painel", "layout");
  // Próximo passo: assinar o plano Proprietário (o anúncio só vai ao ar com o plano ativo)
  redirect("/assinar/proprietario");
}

// ---------------------------------------------------------------------
// Contato público do corretor (aparece no anúncio e na vitrine)
// ---------------------------------------------------------------------
export async function saveBrokerContact(formData: FormData): Promise<void> {
  const adv = await getAdvertiser();
  if (!adv?.broker) redirect("/painel/cadastro");
  const parsed = parseBrokerContact({
    whatsapp: formData.get("whatsapp"),
    email: formData.get("publicEmail"),
    officePhone: formData.get("officePhone"),
    officeAddress: formData.get("officeAddress"),
  });
  if (!parsed.ok) redirect(`/painel/cadastro?erro_contato=${encodeURIComponent(parsed.error)}#contato`);
  const supabase = await createClient();
  const { error } = await supabase.from("broker_contacts").upsert({
    profile_id: adv.user.id,
    whatsapp: parsed.value.whatsapp,
    public_email: parsed.value.publicEmail,
    office_phone: parsed.value.officePhone,
    office_address: parsed.value.officeAddress,
  });
  if (error) redirect(`/painel/cadastro?erro_contato=${encodeURIComponent("Não foi possível salvar agora. Tente de novo.")}#contato`);
  revalidatePath("/c/[slug]", "page");
  redirect("/painel/cadastro?contato=salvo#contato");
}

// ---------------------------------------------------------------------
// Avisos pelo WhatsApp (opt-in explícito, registrado em consents)
// ---------------------------------------------------------------------
export async function setWhatsAppAlerts(formData: FormData): Promise<void> {
  const adv = await getAdvertiser();
  if (!adv) redirect("/entrar?voltar=/painel/cadastro");
  const on = formData.get("ligar") === "1";
  const db = createAdminClient();
  if (on) {
    const phone = adv.profile.phone_verified_at ? adv.profile.phone : null;
    if (!phone) redirect("/painel/cadastro?avisos=sem-celular#avisos");
    // Uma autorização ativa por vez: a nova (com o número atual) substitui a anterior
    await db.from("consents").update({ revoked_at: new Date().toISOString() }).eq("profile_id", adv.user.id).eq("purpose", WHATSAPP_CONSENT.purpose).is("revoked_at", null);
    const { error } = await db.from("consents").insert({
      subject_phone_e164: phone,
      profile_id: adv.user.id,
      purpose: WHATSAPP_CONSENT.purpose,
      text_version: WHATSAPP_CONSENT.version,
      text_snapshot: WHATSAPP_CONSENT.text(formatPhone(phone)),
      ip_hash: await requestIpHash(),
      user_agent: await requestUserAgent(),
    });
    if (error) throw error;
  } else {
    await db.from("consents").update({ revoked_at: new Date().toISOString() }).eq("profile_id", adv.user.id).eq("purpose", WHATSAPP_CONSENT.purpose).is("revoked_at", null);
  }
  revalidatePath("/painel/cadastro");
  revalidatePath("/conta/privacidade");
  redirect(`/painel/cadastro?avisos=${on ? "ligados" : "desligados"}#avisos`);
}
