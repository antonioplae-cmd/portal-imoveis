import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPhone, maskPhone, whatsappUrl } from "@/lib/domain/phone";
import { SITE } from "@/config/site";

export type BrokerContactTeaser = { phoneMasked: string | null; officeAddress: string | null; hasEmail: boolean; hasOfficePhone: boolean };

export type BrokerContact = {
  name: string;
  phone: string | null;
  phoneDisplay: string | null;
  whatsapp: string | null;
  email: string | null;
  officePhone: string | null;
  officePhoneDisplay: string | null;
  officeAddress: string | null;
};

type Row = {
  display_name: string;
  creci_status: string;
  is_sample: boolean;
  phone: string | null;
  phone_verified_at: string | null;
  whatsapp: boolean;
  public_email: string | null;
  office_phone: string | null;
  office_address: string | null;
};

async function load(brokerId: string): Promise<Row | null> {
  const db = createAdminClient();
  const [{ data: b }, { data: p }, { data: c }] = await Promise.all([
    db.from("brokers").select("display_name, creci_status, is_sample").eq("profile_id", brokerId).maybeSingle(),
    db.from("profiles").select("phone, phone_verified_at").eq("id", brokerId).maybeSingle(),
    db.from("broker_contacts").select("whatsapp, public_email, office_phone, office_address").eq("profile_id", brokerId).maybeSingle(),
  ]);
  if (!b || b.creci_status !== "approved") return null;
  return {
    ...b,
    phone: p?.phone_verified_at ? p.phone : null,
    phone_verified_at: p?.phone_verified_at ?? null,
    whatsapp: c?.whatsapp ?? true,
    public_email: c?.public_email ?? null,
    office_phone: c?.office_phone ?? null,
    office_address: c?.office_address ?? null,
  };
}

/** O que aparece antes do clique em "Ver telefone" (corretor aprovado; no de exemplo o clique avisa que não há contato real) */
export async function brokerContactTeaser(brokerId: string): Promise<BrokerContactTeaser | null> {
  const r = await load(brokerId);
  if (!r) return null;
  return { phoneMasked: r.phone ? maskPhone(r.phone) : null, officeAddress: r.office_address, hasEmail: !!r.public_email, hasOfficePhone: !!r.office_phone };
}

/** Contato completo (só pelo servidor, depois do clique, com limite por IP) */
export async function brokerContact(brokerId: string, listing: { title: string; code: string } | null): Promise<{ contact: BrokerContact | null; isSample: boolean }> {
  const r = await load(brokerId);
  if (!r) return { contact: null, isSample: false };
  if (r.is_sample) return { contact: null, isSample: true };
  const message = listing
    ? `Olá, ${r.display_name}! Vi o imóvel "${listing.title}" (código ${listing.code}) no ${SITE.name} e gostaria de mais informações.`
    : `Olá, ${r.display_name}! Vi sua página no ${SITE.name} e gostaria de falar sobre imóveis.`;
  return {
    isSample: false,
    contact: {
      name: r.display_name,
      phone: r.phone,
      phoneDisplay: r.phone ? formatPhone(r.phone) : null,
      whatsapp: r.phone && r.whatsapp ? whatsappUrl(r.phone, message) : null,
      email: r.public_email,
      officePhone: r.office_phone,
      officePhoneDisplay: r.office_phone ? formatPhone(r.office_phone) : null,
      officeAddress: r.office_address,
    },
  };
}
