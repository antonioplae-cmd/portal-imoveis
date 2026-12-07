import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildOtpMessage, buildTemplateMessage, buildTextMessage, cleanParam, deliveryProblem, fromWaNumber, isOptOut,
  parseWebhook, signBody, toWaNumber, verifySignature,
} from "@/lib/whatsapp/payload";
import { WHATSAPP_TEMPLATES } from "@/config/whatsapp";

describe("mensagens do WhatsApp", () => {
  it("número só com dígitos na ida e com + na volta", () => {
    expect(toWaNumber("+55 11 98765-4321")).toBe("5511987654321");
    expect(fromWaNumber("5511987654321")).toBe("+5511987654321");
  });

  it("código de confirmação: modelo de autenticação com o código no corpo e no botão de copiar", () => {
    const m = buildOtpMessage({ to: "+5511987654321", template: "codigo_verificacao", language: "pt_BR", code: "123456" });
    expect(m).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "5511987654321",
      type: "template",
      template: {
        name: "codigo_verificacao",
        language: { code: "pt_BR" },
        components: [
          { type: "body", parameters: [{ type: "text", text: "123456" }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "123456" }] },
        ],
      },
    });
  });

  it("aviso: parâmetros na ordem, sem quebra de linha nem parâmetro vazio", () => {
    const m = buildTemplateMessage({ to: "+5511987654321", name: "novo_contato", language: "pt_BR", body: ["Maria\nSouza", "", "https://x.com/painel"] });
    const body = m.template.components[0];
    expect(body.parameters.map((p) => p.text)).toEqual(["Maria Souza", "-", "https://x.com/painel"]);
    expect(m.template.components).toHaveLength(1);
    expect(cleanParam("a".repeat(400)).length).toBe(300);
    expect(cleanParam("a     b")).toBe("a b");
  });

  it("cada modelo do site tem exemplo para todos os parâmetros do texto", () => {
    for (const t of Object.values(WHATSAPP_TEMPLATES)) {
      const vars = t.text.match(/\{\{\d+\}\}/g) ?? [];
      expect(vars.length, t.name).toBe(t.example.length);
      expect(t.name).toMatch(/^[a-z0-9_]+$/);
      expect(t.text).toContain("SAIR");
    }
  });

  it("texto livre (resposta ao SAIR)", () => {
    expect(buildTextMessage("+5511987654321", "ok")).toMatchObject({ to: "5511987654321", type: "text", text: { body: "ok", preview_url: false } });
  });
});

describe("webhook do WhatsApp", () => {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });

  it("aceita só a assinatura feita com o segredo do app sobre o corpo exato", () => {
    const sig = signBody(body, "segredo");
    expect(verifySignature(body, sig, "segredo")).toBe(true);
    expect(verifySignature(body + " ", sig, "segredo")).toBe(false);
    expect(verifySignature(body, sig, "outro")).toBe(false);
    expect(verifySignature(body, null, "segredo")).toBe(false);
    expect(verifySignature(body, "sha256=zz", "segredo")).toBe(false);
    expect(verifySignature(body, sig, "")).toBe(false);
  });

  it("lê avisos de entrega (com erro) e mensagens recebidas", () => {
    const parsed = parseWebhook({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "WABA",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: { display_phone_number: "551100000000", phone_number_id: "123" },
                statuses: [
                  { id: "wamid.A", status: "delivered", timestamp: "1", recipient_id: "5511987654321" },
                  { id: "wamid.B", status: "failed", timestamp: "1", recipient_id: "5511987654321", errors: [{ code: 131026, title: "Message undeliverable" }] },
                  { id: "wamid.C", status: "desconhecido" },
                ],
                messages: [{ from: "5511987654321", id: "wamid.IN", timestamp: "1", type: "text", text: { body: "Sair" } }],
              },
            },
            { field: "account_update", value: {} },
          ],
        },
      ],
    });
    expect(parsed.statuses).toEqual([
      { messageId: "wamid.A", status: "delivered", recipient: "5511987654321", errorCode: null, errorTitle: null },
      { messageId: "wamid.B", status: "failed", recipient: "5511987654321", errorCode: 131026, errorTitle: "Message undeliverable" },
    ]);
    expect(parsed.messages).toEqual([{ id: "wamid.IN", from: "5511987654321", type: "text", text: "Sair" }]);
    expect(parseWebhook({ object: "page", entry: [] })).toEqual({ statuses: [], messages: [] });
    expect(parseWebhook(null)).toEqual({ statuses: [], messages: [] });
  });

  it("reconhece pedidos de saída sem confundir com conversa", () => {
    for (const t of ["SAIR", "sair", " Parar ", "STOP", "Não quero mais", "cancelar."]) expect(isOptOut(t), t).toBe(true);
    for (const t of ["quero sair de casa", "oi", "", null]) expect(isOptOut(t)).toBe(false);
  });

  it("explica as falhas de entrega mais comuns", () => {
    expect(deliveryProblem(131026)).toContain("não recebe mensagens no WhatsApp");
    expect(deliveryProblem(130429)).toContain("Muitas mensagens");
    expect(deliveryProblem(null)).toBeNull();
    expect(deliveryProblem(999)).toBe("O WhatsApp não entregou a mensagem.");
  });
});

describe("cliente da Cloud API", () => {
  const ENV = { ...process.env };
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    process.env = { ...ENV };
    vi.unstubAllGlobals();
  });

  it("envia para /<versão>/<id do número>/messages com o token e devolve o id da mensagem", async () => {
    Object.assign(process.env, { WHATSAPP_PHONE_NUMBER_ID: "999", WHATSAPP_ACCESS_TOKEN: "tok", WHATSAPP_API_URL: "https://api.teste", WHATSAPP_API_VERSION: "v26.0" });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ messaging_product: "whatsapp", contacts: [{ input: "5511987654321", wa_id: "5511987654321" }], messages: [{ id: "wamid.OK" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { WhatsAppOtpProvider } = await import("@/lib/otp");
    const id = await new WhatsAppOtpProvider().send("+5511987654321", "654321");
    expect(id).toBe("wamid.OK");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.teste/v26.0/999/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const sent = JSON.parse(String(init.body));
    expect(sent.template.name).toBe("codigo_verificacao");
    expect(sent.template.language.code).toBe("pt_BR");
    expect(sent.template.components[0].parameters[0].text).toBe("654321");
  });

  it("erro da API vira WhatsAppApiError com o código da Meta", async () => {
    Object.assign(process.env, { WHATSAPP_PHONE_NUMBER_ID: "999", WHATSAPP_ACCESS_TOKEN: "tok" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: 132001, message: "Template name does not exist in the translation", error_data: { details: "template name (x) does not exist in pt_BR" } } }), { status: 404 })));
    const { sendWhatsApp, WhatsAppApiError } = await import("@/lib/whatsapp/client");
    const err = await sendWhatsApp(buildTextMessage("+5511987654321", "oi")).catch((e) => e);
    expect(err).toBeInstanceOf(WhatsAppApiError);
    expect(err.code).toBe(132001);
    expect(err.message).toContain("does not exist in pt_BR");
  });

  it("sem configuração: simulado na versão de teste, falha em produção", async () => {
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "info").mockImplementation(() => {});
    delete process.env.NEXT_PUBLIC_SITE_MODE;
    const preview = await import("@/lib/whatsapp/client");
    expect(await preview.sendWhatsApp(buildTextMessage("+5511987654321", "oi"))).toMatch(/^simulado\./);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.resetModules();
    process.env.NEXT_PUBLIC_SITE_MODE = "production";
    const prod = await import("@/lib/whatsapp/client");
    await expect(prod.sendWhatsApp(buildTextMessage("+5511987654321", "oi"))).rejects.toThrow("não configurado");
    const { getOtpProvider } = await import("@/lib/otp");
    await expect(getOtpProvider().send("+5511987654321", "123456")).rejects.toThrow("não funciona em produção");
  });
});
