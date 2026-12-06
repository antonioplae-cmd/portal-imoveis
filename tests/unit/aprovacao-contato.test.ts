import { describe, expect, it } from "vitest";
import { errorKey, ownerApprovalMessage, ownerLinkExpiry, parseOwnerContact, VISIT_STATUS_LABEL } from "@/lib/domain/visits";
import { parseBrokerContact } from "@/lib/domain/broker-contact";
import { maskPhone } from "@/lib/domain/phone";

describe("contato do proprietário", () => {
  it("vazio é 'não informado'", () => {
    expect(parseOwnerContact({})).toEqual({ ok: true, value: null });
  });
  it("exige nome completo e celular ou e-mail válidos", () => {
    expect(parseOwnerContact({ name: "Marta Souza", phone: "(11) 98888-7777" })).toEqual({ ok: true, value: { name: "Marta Souza", phone: "+5511988887777", email: null } });
    expect(parseOwnerContact({ name: " Marta  Souza ", email: "Marta@Exemplo.com" })).toEqual({ ok: true, value: { name: "Marta Souza", phone: null, email: "marta@exemplo.com" } });
    expect(parseOwnerContact({ name: "Marta", phone: "11988887777" }).ok).toBe(false);
    expect(parseOwnerContact({ name: "Marta Souza" }).ok).toBe(false);
    expect(parseOwnerContact({ name: "Marta Souza", phone: "123" }).ok).toBe(false);
    expect(parseOwnerContact({ name: "Marta Souza", email: "marta@" }).ok).toBe(false);
  });
});

describe("link do proprietário", () => {
  const now = new Date("2026-12-06T15:00:00Z");
  it("vence em 7 dias ou no horário da visita, o que vier antes", () => {
    expect(ownerLinkExpiry(now, new Date("2026-12-08T13:00:00Z")).toISOString()).toBe("2026-12-08T13:00:00.000Z");
    expect(ownerLinkExpiry(now, new Date("2027-01-20T13:00:00Z")).toISOString()).toBe("2026-12-13T15:00:00.000Z");
  });
  it("mensagem do WhatsApp traz o primeiro nome, o imóvel, o horário e o link", () => {
    const m = ownerApprovalMessage({ ownerName: "Marta Souza", brokerName: "Ana Ribeiro", listingTitle: "Apartamento em Pinheiros", when: "seg., 8 de dez. às 10:00", url: "https://x/visita/proprietario/abc", siteName: "Quadra" });
    expect(m).toMatch(/^Olá, Marta! Aqui é Ana Ribeiro\./);
    expect(m).toContain("Apartamento em Pinheiros");
    expect(m).toContain("https://x/visita/proprietario/abc");
  });
  it("tem rótulo e mensagem de erro", () => {
    expect(VISIT_STATUS_LABEL.awaiting_owner).toBe("Aguardando o proprietário");
    expect(errorKey('P0001: VISIT_OWNER_CONTACT')).toBe("VISIT_OWNER_CONTACT");
  });
});

describe("contato público do corretor", () => {
  it("aceita campos vazios e normaliza os preenchidos", () => {
    expect(parseBrokerContact({ whatsapp: "on" })).toEqual({ ok: true, value: { whatsapp: true, publicEmail: null, officePhone: null, officeAddress: null } });
    expect(parseBrokerContact({ email: "Ana@Imob.com.br", officePhone: "(11) 3456-7890", officeAddress: " Rua A,  10 - Pinheiros " })).toEqual({
      ok: true,
      value: { whatsapp: false, publicEmail: "ana@imob.com.br", officePhone: "+551134567890", officeAddress: "Rua A, 10 - Pinheiros" },
    });
  });
  it("recusa dados inválidos e links no endereço", () => {
    expect(parseBrokerContact({ email: "ana@" }).ok).toBe(false);
    expect(parseBrokerContact({ officePhone: "1234" }).ok).toBe(false);
    expect(parseBrokerContact({ officeAddress: "Veja www.site.com" }).ok).toBe(false);
  });
  it("esconde o fim do celular antes do clique", () => {
    expect(maskPhone("+5511987654321")).toBe("(11) 98•••-••••");
  });
});
