"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/data/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyStoredFiles } from "@/lib/server/upload-check";
import { DOCUMENT_KINDS, IMAGE_KINDS } from "@/lib/domain/file-type";
import { isValidCpf, normalizeCpf } from "@/lib/domain/cpf";
import { isAdultBirthDate, isFullName, VISIT_RULES } from "@/lib/domain/visits";
import { BACKGROUND_CONSENT, VISITOR_IDENTITY_CONSENT } from "@/lib/domain/consents";
import { hashCpf } from "@/lib/server/hash";
import { requestIpHash, requestUserAgent } from "@/lib/server/request";
import { verificationDocExists } from "@/lib/server/storage";
import { getBackgroundChecker, getIdentityVerifier } from "@/lib/visits/verifiers";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";

export type VerifyState = { error?: string; fields?: Record<string, string> };

/** Só caminhos internos (evita redirecionar para outro site) */
function safeBack(value: FormDataEntryValue | null): string | null {
  const v = String(value ?? "");
  return v.startsWith("/") && !v.startsWith("//") && !v.includes("\\") ? v.slice(0, 300) : null;
}

async function notifyAdmins(subject: string) {
  for (const to of (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean)) {
    await sendEmail({ to, template: "admin_visitor_pending", subject, text: `Conferir em ${SITE.url}/admin/visitantes` });
  }
}

export async function submitIdentity(_: VerifyState, formData: FormData): Promise<VerifyState> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta/verificacao");
  const fullName = String(formData.get("fullName") ?? "").trim().replace(/\s+/g, " ");
  const cpf = normalizeCpf(String(formData.get("cpf") ?? ""));
  const birthDate = String(formData.get("birthDate") ?? "");
  const documentPath = String(formData.get("documentPath") ?? "");
  const selfiePath = String(formData.get("selfiePath") ?? "");
  const fields = { fullName, cpf: String(formData.get("cpf") ?? ""), birthDate };

  const db = createAdminClient();
  const { data: profile } = await db.from("profiles").select("phone, phone_verified_at").eq("id", user.id).single();
  if (!profile?.phone_verified_at) return { error: "Confirme seu celular antes de enviar.", fields };
  if (!isFullName(fullName)) return { error: "Informe seu nome completo, como está no documento.", fields };
  if (!isValidCpf(cpf)) return { error: "CPF inválido. Confira os números.", fields };
  if (!isAdultBirthDate(birthDate)) return { error: "Informe uma data de nascimento válida. É preciso ter 18 anos ou mais.", fields };
  if (!documentPath || !selfiePath) return { error: "Envie a foto do documento e a selfie.", fields };
  const prefix = `${user.id}/`;
  if (!documentPath.startsWith(prefix) || !selfiePath.startsWith(prefix)) return { error: "Envie os arquivos de novo.", fields };
  if (!(await verificationDocExists(documentPath)) || !(await verificationDocExists(selfiePath))) {
    return { error: "Não encontramos os arquivos enviados. Envie de novo.", fields };
  }
  const [docOk, selfieOk] = await Promise.all([
    verifyStoredFiles("verification-docs", [documentPath], DOCUMENT_KINDS),
    verifyStoredFiles("verification-docs", [selfiePath], IMAGE_KINDS),
  ]);
  if (!docOk || !selfieOk) return { error: "Algum arquivo não é uma imagem ou PDF válido. Envie de novo.", fields };
  if (formData.get("consent") !== "on") return { error: "Confirme a autorização para continuar.", fields };

  const { data: current } = await db.from("visitor_verifications").select("status, blocked_at").eq("profile_id", user.id).maybeSingle();
  if (current?.blocked_at) return { error: "Sua conta não pode agendar visitas. Fale com o suporte.", fields };
  if (current && current.status !== "rejected") return { error: "Sua identidade já foi enviada.", fields };

  const cpfHash = hashCpf(cpf);
  const { data: dup } = await db
    .from("visitor_verifications")
    .select("profile_id")
    .eq("cpf_hash", cpfHash)
    .neq("status", "rejected")
    .neq("profile_id", user.id)
    .maybeSingle();
  if (dup) return { error: "Este CPF já está confirmado em outra conta. Se ele é seu, fale com o suporte.", fields };

  const result = await getIdentityVerifier().check({ fullName, cpf, birthDate, documentPath, selfiePath });
  const now = new Date().toISOString();
  const record = {
    full_name: fullName,
    cpf_hash: cpfHash,
    birth_date: birthDate,
    document_path: documentPath,
    selfie_path: selfiePath,
    status: result.status,
    source: result.source,
    rejection_reason: result.status === "rejected" ? result.reason ?? "Não foi possível confirmar a identidade" : null,
    reviewed_at: result.status === "pending" ? null : now,
    reviewed_by: null,
    submitted_at: now,
  };
  const { error } = current
    ? await db.from("visitor_verifications").update(record).eq("profile_id", user.id)
    : await db.from("visitor_verifications").insert({ ...record, profile_id: user.id });
  if (error) {
    console.error(error);
    return { error: "Não foi possível salvar agora. Tente de novo.", fields };
  }
  await db.from("consents").insert({
    profile_id: user.id,
    subject_phone_e164: profile.phone,
    purpose: "visitor_identity",
    text_version: VISITOR_IDENTITY_CONSENT.version,
    text_snapshot: VISITOR_IDENTITY_CONSENT.text,
    ip_hash: await requestIpHash(),
    user_agent: await requestUserAgent(),
  });
  await db.from("audit_log").insert({ actor_id: user.id, action: "visitor_identity_submitted", target_table: "visitor_verifications", target_id: user.id, details: { status: result.status, source: result.source } });
  if (!user.fullName) await db.from("profiles").update({ full_name: fullName }).eq("id", user.id);
  if (result.status === "pending") await notifyAdmins("Identidade de visitante para conferir");

  revalidatePath("/conta/verificacao");
  const back = safeBack(formData.get("voltar"));
  redirect(back && result.status === "approved" ? back : "/conta/verificacao?enviado=1");
}

export async function submitBackgroundCheck(_: VerifyState, formData: FormData): Promise<VerifyState> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta/verificacao");
  const cpf = normalizeCpf(String(formData.get("cpf") ?? ""));
  const motherName = String(formData.get("motherName") ?? "").trim().replace(/\s+/g, " ");
  const fields = { motherName };

  const checker = getBackgroundChecker();
  if (!checker) return { error: "A conferência de antecedentes ainda não está disponível.", fields };

  const db = createAdminClient();
  const { data: v } = await db.from("visitor_verifications").select("full_name, cpf_hash, birth_date, status, blocked_at").eq("profile_id", user.id).maybeSingle();
  if (!v || v.status !== "approved" || v.blocked_at) return { error: "Confirme sua identidade primeiro.", fields };
  if (!isValidCpf(cpf) || hashCpf(cpf) !== v.cpf_hash) return { error: "O CPF não confere com o da sua identidade confirmada.", fields };
  if (!isFullName(motherName)) return { error: "Informe o nome completo da sua mãe, como está no documento.", fields };
  if (formData.get("consent") !== "on") return { error: "Confirme a autorização para continuar.", fields };

  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { count } = await db.from("background_checks").select("id", { count: "exact", head: true }).eq("profile_id", user.id).gte("requested_at", since);
  if ((count ?? 0) >= VISIT_RULES.maxBackgroundChecksPer30Days) {
    return { error: "Você já fez 3 consultas nos últimos 30 dias. Tente de novo mais tarde.", fields };
  }

  const result = await checker.check({ fullName: v.full_name, cpf, birthDate: v.birth_date, motherName });
  const now = new Date();
  await db.from("background_checks").insert({
    profile_id: user.id,
    provider: result.provider,
    reference: result.reference ?? null,
    status: result.status,
    findings: result.findings ?? null,
    completed_at: result.status === "error" ? null : now.toISOString(),
    expires_at: result.status === "clear" ? new Date(now.getTime() + VISIT_RULES.backgroundValidDays * 86400_000).toISOString() : null,
  });
  const { data: profile } = await db.from("profiles").select("phone").eq("id", user.id).single();
  await db.from("consents").insert({
    profile_id: user.id,
    subject_phone_e164: profile?.phone ?? null,
    purpose: "background_check",
    text_version: BACKGROUND_CONSENT.version,
    text_snapshot: BACKGROUND_CONSENT.text,
    ip_hash: await requestIpHash(),
    user_agent: await requestUserAgent(),
  });
  await db.from("audit_log").insert({ actor_id: user.id, action: "background_check", target_table: "background_checks", target_id: user.id, details: { status: result.status, provider: result.provider } });

  if (result.status === "error") return { error: "O serviço de consulta não respondeu. Tente de novo em alguns minutos.", fields };
  if (result.status === "review") await notifyAdmins("Consulta de antecedentes para analisar");

  revalidatePath("/conta/verificacao");
  const back = safeBack(formData.get("voltar"));
  redirect(back && result.status === "clear" ? back : "/conta/verificacao?consulta=1");
}
