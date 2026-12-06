import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";
import { formatVisitTime } from "@/lib/visits/format";

type Admin = ReturnType<typeof createAdminClient>;

export const ACCOUNT_ERRORS: Record<string, string> = {
  ACCOUNT_ADMIN: "Contas da equipe são excluídas por outra pessoa da equipe.",
  ACCOUNT_SUBSCRIPTION: "Cancele a assinatura antes de excluir a conta, para não haver novas cobranças.",
  ACCOUNT_AGENCY: "Remova os corretores da sua imobiliária antes de excluir a conta.",
  ACCOUNT_NOT_FOUND: "Conta não encontrada.",
};

/** Apaga tudo o que está na pasta da pessoa num bucket (os caminhos começam pelo id dela) */
async function removeFolder(db: Admin, bucket: string, prefix: string, depth = 0): Promise<number> {
  if (depth > 3) return 0;
  const { data } = await db.storage.from(bucket).list(prefix, { limit: 1000 });
  if (!data?.length) return 0;
  const files = data.filter((o) => o.id).map((o) => `${prefix}/${o.name}`);
  const folders = data.filter((o) => !o.id).map((o) => `${prefix}/${o.name}`);
  let n = 0;
  if (files.length) {
    await db.storage.from(bucket).remove(files);
    n += files.length;
  }
  for (const f of folders) n += await removeFolder(db, bucket, f, depth + 1);
  return n;
}

/**
 * Exclui a conta e os dados pessoais. Fica só o registro mínimo exigido por lei
 * (pagamentos, por 5 anos), sem dados de contato. Devolve o código de erro quando não pode.
 */
export async function deleteAccount(profileId: string, requestedBy: "self" | "admin"): Promise<{ ok: true } | { ok: false; code: string }> {
  const db = createAdminClient();
  const { data: user } = await db.auth.admin.getUserById(profileId);
  const email = user.user?.email ?? null;

  // Visitas futuras: a outra pessoa é avisada antes de tudo sumir
  const { data: visits } = await db
    .from("visits")
    .select("id, advertiser_id, visitor_id, scheduled_at, listings(title)")
    .or(`visitor_id.eq.${profileId},advertiser_id.eq.${profileId}`)
    .in("status", ["requested", "awaiting_owner", "confirmed"])
    .gt("scheduled_at", new Date().toISOString());

  const { error } = await db.rpc("prepare_account_deletion", { p_profile: profileId, p_requested_by: requestedBy });
  if (error) {
    const code = Object.keys(ACCOUNT_ERRORS).find((k) => error.message.includes(k));
    if (!code) throw error;
    return { ok: false, code };
  }

  for (const bucket of ["listing-media", "verification-docs", "avatars"]) {
    await removeFolder(db, bucket, profileId);
  }

  const { error: authError } = await db.auth.admin.deleteUser(profileId);
  if (authError) throw authError;

  for (const v of visits ?? []) {
    const other = v.visitor_id === profileId ? v.advertiser_id : v.visitor_id;
    const { data: o } = await db.auth.admin.getUserById(other);
    if (!o.user?.email) continue;
    const title = (v.listings as unknown as { title: string } | null)?.title ?? "imóvel";
    await sendEmail({
      to: o.user.email,
      profileId: other,
      template: "visit_cancelled_account_deleted",
      subject: `Visita cancelada: ${title}`,
      text: `A visita de ${formatVisitTime(v.scheduled_at)} foi cancelada porque a outra pessoa excluiu a conta.\n\n${SITE.url}`,
    });
  }
  if (email) {
    await sendEmail({
      to: email,
      profileId: null,
      log: false,
      template: "account_deleted",
      subject: `Sua conta no ${SITE.name} foi excluída`,
      text:
        `A sua conta e os seus dados pessoais foram excluídos.\n\n` +
        `Se você tinha assinatura, o histórico de pagamentos fica guardado por 5 anos, sem dados de contato, porque a lei exige.\n\n` +
        `Se não foi você quem pediu, responda este e-mail.`,
    });
  }
  return { ok: true };
}

/** Dados da pessoa, para download (portabilidade, LGPD art. 18). Não inclui dados de outras pessoas. */
export async function exportAccountData(profileId: string): Promise<Record<string, unknown>> {
  const db = createAdminClient();
  const { data: user } = await db.auth.admin.getUserById(profileId);
  const q = async (table: string, columns: string, column = "profile_id") => {
    const { data } = await db.from(table).select(columns).eq(column, profileId);
    return data ?? [];
  };
  const [profile, broker, owner, contacts] = await Promise.all([
    db.from("profiles").select("full_name, role, phone, phone_verified_at, created_at, suspended_at").eq("id", profileId).maybeSingle(),
    db.from("brokers").select("display_name, creci, creci_uf, creci_status, slug, bio, created_at").eq("profile_id", profileId).maybeSingle(),
    db.from("owners").select("display_name, ownership_declared_at, created_at").eq("profile_id", profileId).maybeSingle(),
    db.from("broker_contacts").select("whatsapp, public_email, office_phone, office_address").eq("profile_id", profileId).maybeSingle(),
  ]);
  const [listings, consents, favorites, savedSearches, investorAlerts, leadsSent, visits, verification, backgroundChecks, reviews, reports, subscriptions, notifications] =
    await Promise.all([
      q("listings", "id, title, status, purpose, property_type, price_cents, area_m2, bedrooms, created_at, published_at, listing_private(cep, street, number, complement, owner_name, owner_phone, owner_email)", "advertiser_id"),
      q("consents", "purpose, text_version, text_snapshot, granted_at, revoked_at"),
      q("favorites", "listing_id, created_at"),
      q("saved_searches", "*"),
      q("investor_alerts", "*"),
      q("leads", "listing_id, message, created_at, status", "buyer_profile_id"),
      q("visits", "listing_id, scheduled_at, status, visitor_note, created_at", "visitor_id"),
      q("visitor_verifications", "full_name, birth_date, status, submitted_at, reviewed_at"),
      q("background_checks", "status, requested_at, completed_at, expires_at"),
      q("broker_reviews", "broker_id, rating, comment, created_at", "reviewer_id"),
      q("reports", "listing_id, reason, details, status, created_at", "reporter_profile_id"),
      q("subscriptions", "plan_id, status, provider, created_at, current_period_end, cancel_at_period_end"),
      q("notifications_log", "channel, template, sent_at"),
    ]);
  return {
    gerado_em: new Date().toISOString(),
    site: SITE.name,
    aviso: "Seus dados pessoais guardados no site. Contatos recebidos de outras pessoas ficam no painel e não entram aqui, porque são dados delas.",
    conta: { email: user.user?.email ?? null, criada_em: user.user?.created_at ?? null, ultimo_acesso: user.user?.last_sign_in_at ?? null, ...(profile.data ?? {}) },
    corretor: broker.data,
    contato_publico: contacts.data,
    proprietario: owner.data,
    anuncios: listings,
    consentimentos: consents,
    favoritos: favorites,
    buscas_salvas: savedSearches,
    alertas_investidor: investorAlerts,
    contatos_enviados: leadsSent,
    visitas_pedidas: visits,
    identidade: verification,
    conferencias_de_antecedentes: backgroundChecks,
    avaliacoes_escritas: reviews,
    denuncias_feitas: reports,
    assinaturas: subscriptions,
    emails_enviados: notifications,
  };
}
