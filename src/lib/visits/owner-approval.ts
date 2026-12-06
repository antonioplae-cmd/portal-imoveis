import "server-only";
import { randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { hmac } from "@/lib/server/hash";
import { formatPhone, whatsappUrl } from "@/lib/domain/phone";
import { ownerApprovalMessage, ownerLinkExpiry, shortName, type VisitStatus } from "@/lib/domain/visits";
import { formatVisitTime } from "@/lib/visits/format";
import { sendEmail } from "@/lib/email";
import { SITE } from "@/config/site";

/**
 * Link que o proprietário do imóvel usa para aprovar a visita, sem criar conta.
 * O código sai de HMAC(visita, nonce) com o segredo do servidor: o banco guarda o nonce
 * (para o painel montar de novo o mesmo link do WhatsApp) e o hash do código (para achar o pedido).
 */
function tokenFor(visitId: string, nonce: string): string {
  return Buffer.from(hmac(`${visitId}:${nonce}`, "owner-visit"), "hex").toString("base64url");
}

export function ownerTokenHash(token: string): string {
  return hmac(token, "owner-visit-token");
}

export function ownerLinkUrl(token: string): string {
  return `${SITE.url}/visita/proprietario/${token}`;
}

/** Só aceita códigos com o formato que geramos (evita consultas com lixo) */
export function plausibleToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

type VisitContext = {
  id: string;
  scheduled_at: string;
  status: VisitStatus;
  advertiser_id: string;
  visitor_id: string;
  listing_id: string;
  listingTitle: string;
  brokerName: string;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
};

async function visitContext(visitId: string): Promise<VisitContext | null> {
  const db = createAdminClient();
  const { data: v } = await db
    .from("visits")
    .select("id, scheduled_at, status, advertiser_id, visitor_id, listing_id, listings(title)")
    .eq("id", visitId)
    .maybeSingle();
  if (!v) return null;
  const [{ data: priv }, { data: broker }] = await Promise.all([
    db.from("listing_private").select("owner_name, owner_phone, owner_email").eq("listing_id", v.listing_id).maybeSingle(),
    db.from("brokers").select("display_name").eq("profile_id", v.advertiser_id).maybeSingle(),
  ]);
  return {
    ...v,
    status: v.status as VisitStatus,
    listingTitle: (v.listings as unknown as { title: string } | null)?.title ?? "imóvel",
    brokerName: broker?.display_name ?? "o corretor",
    ownerName: priv?.owner_name ?? null,
    ownerPhone: priv?.owner_phone ?? null,
    ownerEmail: priv?.owner_email ?? null,
  };
}

function whatsappFor(ctx: VisitContext, token: string): string | null {
  if (!ctx.ownerPhone || !ctx.ownerName) return null;
  return whatsappUrl(
    ctx.ownerPhone,
    ownerApprovalMessage({
      ownerName: ctx.ownerName,
      brokerName: ctx.brokerName,
      listingTitle: ctx.listingTitle,
      when: formatVisitTime(ctx.scheduled_at),
      url: ownerLinkUrl(token),
      siteName: SITE.name,
    }),
  );
}

/**
 * Cria (ou troca) o link do proprietário de uma visita que está aguardando aprovação
 * e manda por e-mail quando houver e-mail. Um link novo invalida o anterior.
 */
export async function issueOwnerApproval(visitId: string): Promise<{ emailed: boolean; whatsapp: string | null } | null> {
  const ctx = await visitContext(visitId);
  if (!ctx || ctx.status !== "awaiting_owner" || !ctx.ownerName || (!ctx.ownerPhone && !ctx.ownerEmail)) return null;
  const nonce = randomBytes(12).toString("base64url");
  const token = tokenFor(ctx.id, nonce);
  const channel = ctx.ownerEmail && ctx.ownerPhone ? "email+whatsapp" : ctx.ownerEmail ? "email" : "whatsapp";
  const db = createAdminClient();
  const { error } = await db.from("visit_owner_approvals").upsert({
    visit_id: ctx.id,
    nonce,
    token_hash: ownerTokenHash(token),
    owner_name: ctx.ownerName,
    channel,
    created_at: new Date().toISOString(),
    expires_at: ownerLinkExpiry(new Date(), new Date(ctx.scheduled_at)).toISOString(),
    decided_at: null,
    approved: null,
    note: null,
  });
  if (error) throw error;

  const { data: visitor } = await db.from("visitor_verifications").select("full_name").eq("profile_id", ctx.visitor_id).maybeSingle();
  if (ctx.ownerEmail) {
    await sendEmail({
      to: ctx.ownerEmail,
      template: "visit_owner_approval",
      payload: { visit_id: ctx.id },
      subject: `Pedido de visita ao seu imóvel: ${formatVisitTime(ctx.scheduled_at)}`,
      text:
        `Olá, ${ctx.ownerName.split(" ")[0]}!\n\n` +
        `${ctx.brokerName}, corretor do seu imóvel "${ctx.listingTitle}" no ${SITE.name}, aceitou um pedido de visita e precisa da sua autorização.\n\n` +
        `Quando: ${formatVisitTime(ctx.scheduled_at)}\n` +
        `Visitante: ${shortName(visitor?.full_name ?? "")} (identidade confirmada pelo ${SITE.name} com documento, selfie e CPF)\n\n` +
        `Aprovar ou recusar: ${ownerLinkUrl(token)}\n\n` +
        `Não precisa criar conta. Se você não reconhece este corretor ou este imóvel, é só ignorar: a visita só acontece com a sua aprovação.`,
    });
  }
  return { emailed: !!ctx.ownerEmail, whatsapp: whatsappFor(ctx, token) };
}

export type OwnerLinkInfo = { ownerName: string; ownerPhone: string | null; ownerEmail: string | null; sentAt: string; whatsapp: string | null; expired: boolean };

/** Para o painel do corretor: o link de cada visita aguardando o proprietário (para mandar pelo WhatsApp) */
export async function ownerLinks(visitIds: string[], now: Date): Promise<Map<string, OwnerLinkInfo>> {
  const out = new Map<string, OwnerLinkInfo>();
  if (!visitIds.length) return out;
  const { data } = await createAdminClient()
    .from("visit_owner_approvals")
    .select("visit_id, nonce, created_at, expires_at, decided_at")
    .in("visit_id", visitIds)
    .is("decided_at", null);
  for (const a of data ?? []) {
    const ctx = await visitContext(a.visit_id);
    if (!ctx?.ownerName) continue;
    out.set(a.visit_id, {
      ownerName: ctx.ownerName,
      ownerPhone: ctx.ownerPhone ? formatPhone(ctx.ownerPhone) : null,
      ownerEmail: ctx.ownerEmail,
      sentAt: a.created_at,
      whatsapp: whatsappFor(ctx, tokenFor(a.visit_id, a.nonce)),
      expired: new Date(a.expires_at).getTime() <= now.getTime(),
    });
  }
  return out;
}

export type OwnerRequest = {
  visitId: string;
  ownerName: string;
  status: VisitStatus;
  scheduledAt: string;
  listingTitle: string;
  listingLocation: string;
  brokerName: string;
  brokerCreci: string | null;
  visitorName: string;
  identityApproved: boolean;
  backgroundChecked: boolean;
  visitorNote: string | null;
  expiresAt: string;
  decidedAt: string | null;
  approved: boolean | null;
};

/** Para a página pública do proprietário: o pedido que corresponde ao código do link */
export async function findOwnerRequest(token: string): Promise<OwnerRequest | null> {
  if (!plausibleToken(token)) return null;
  const db = createAdminClient();
  const { data: a } = await db
    .from("visit_owner_approvals")
    .select("visit_id, owner_name, expires_at, decided_at, approved")
    .eq("token_hash", ownerTokenHash(token))
    .maybeSingle();
  if (!a) return null;
  const { data: v } = await db
    .from("visits")
    .select("id, status, scheduled_at, visitor_id, advertiser_id, visitor_note, required_background, listings(title, neighborhoods(name), cities(name, uf))")
    .eq("id", a.visit_id)
    .single();
  if (!v) return null;
  const listing = v.listings as unknown as { title: string; neighborhoods: { name: string } | null; cities: { name: string; uf: string } | null } | null;
  const [{ data: broker }, { data: visitor }, { data: identity }, { data: bg }] = await Promise.all([
    db.from("brokers").select("display_name, creci, creci_uf").eq("profile_id", v.advertiser_id).maybeSingle(),
    db.from("visitor_verifications").select("full_name").eq("profile_id", v.visitor_id).maybeSingle(),
    db.rpc("identity_approved", { p_profile: v.visitor_id }),
    db.rpc("background_clear", { p_profile: v.visitor_id }),
  ]);
  return {
    visitId: v.id,
    ownerName: a.owner_name,
    status: v.status as VisitStatus,
    scheduledAt: v.scheduled_at,
    listingTitle: listing?.title ?? "Imóvel",
    listingLocation: [listing?.neighborhoods?.name, listing?.cities ? `${listing.cities.name} - ${listing.cities.uf}` : null].filter(Boolean).join(", "),
    brokerName: broker?.display_name ?? "Corretor",
    brokerCreci: broker?.creci ? `CRECI ${broker.creci}${broker.creci_uf ? `-${broker.creci_uf}` : ""}` : null,
    visitorName: shortName(visitor?.full_name ?? ""),
    identityApproved: identity === true,
    backgroundChecked: v.required_background && bg === true,
    visitorNote: v.visitor_note,
    expiresAt: a.expires_at,
    decidedAt: a.decided_at,
    approved: a.approved,
  };
}
