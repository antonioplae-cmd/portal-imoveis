import { describe, expect, it } from "vitest";
import { isValidCpf, normalizeCpf } from "@/lib/domain/cpf";
import { formatPhone, normalizeBrPhone, whatsappUrl } from "@/lib/domain/phone";
import { namesMatch, normalizeCreci } from "@/lib/domain/creci";
import { approximatePoint, centsToInput, distanceMeters, missingSteps, nextStep, normalizeAddress, parseBRLToCents } from "@/lib/domain/listing";
import { dhashFromGray, hammingDistance } from "@/lib/domain/dhash";
import { TemplateListingCopyProvider } from "@/lib/ai/listing-copy";
import { creciConsultUrl } from "@/config/creci";

describe("CPF", () => {
  it("aceita CPF com dígitos verificadores corretos, com ou sem máscara", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("52998224725")).toBe(true);
  });
  it("recusa dígito errado, sequências repetidas e tamanho errado", () => {
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(isValidCpf("5299822472")).toBe(false);
    expect(normalizeCpf("529.982.247-25")).toBe("52998224725");
  });
});

describe("telefone", () => {
  it("normaliza celular e fixo brasileiros para E.164", () => {
    expect(normalizeBrPhone("(11) 98765-4321")).toBe("+5511987654321");
    expect(normalizeBrPhone("+55 11 98765 4321")).toBe("+5511987654321");
    expect(normalizeBrPhone("11 3456-7890")).toBe("+551134567890");
  });
  it("recusa números implausíveis", () => {
    expect(normalizeBrPhone("(11) 88765-4321")).toBeNull(); // celular sem o 9
    expect(normalizeBrPhone("(01) 98765-4321")).toBeNull();
    expect(normalizeBrPhone("12345")).toBeNull();
    expect(normalizeBrPhone("11 1456-7890")).toBeNull();
  });
  it("formata e monta o link do WhatsApp", () => {
    expect(formatPhone("+5511987654321")).toBe("(11) 98765-4321");
    expect(whatsappUrl("+5511987654321", "Olá, tudo bem?")).toBe("https://wa.me/5511987654321?text=Ol%C3%A1%2C%20tudo%20bem%3F");
  });
});

describe("CRECI", () => {
  it("normaliza os formatos comuns de pessoa física", () => {
    expect(normalizeCreci("123456")).toBe("123456");
    expect(normalizeCreci("123.456-F")).toBe("123456");
    expect(normalizeCreci("CRECI 012345F")).toBe("12345");
  });
  it("recusa pessoa jurídica e lixo", () => {
    expect(normalizeCreci("12345-J")).toBeNull();
    expect(normalizeCreci("abc")).toBeNull();
    expect(normalizeCreci("1")).toBeNull();
  });
  it("compara nomes pelo primeiro e último nome, sem acentos", () => {
    expect(namesMatch("Ana Paula Ribeiro", "ANA RIBEIRO")).toBe(true);
    expect(namesMatch("José da Silva", "Jose Silva")).toBe(true);
    expect(namesMatch("Ana Ribeiro", "Ana Souza")).toBe(false);
  });
  it("aponta a consulta do regional conhecido e busca nos demais", () => {
    expect(creciConsultUrl("SP", "123")).toContain("crecisp.gov.br");
    expect(creciConsultUrl("BA", "123")).toContain("google.com/search");
  });
});

describe("anúncio", () => {
  it("converte preço digitado em centavos", () => {
    expect(parseBRLToCents("850.000")).toBe(85_000_000);
    expect(parseBRLToCents("R$ 1.250.000,50")).toBe(125_000_050);
    expect(parseBRLToCents("3500")).toBe(350_000);
    expect(parseBRLToCents("3.500,5")).toBe(350_050);
    expect(parseBRLToCents("")).toBeNull();
    expect(parseBRLToCents("abc")).toBeNull();
    expect(centsToInput(85_000_000)).toBe("850.000");
  });
  it("ponto aproximado fica entre 150 e 300 m e é estável para o mesmo anúncio", () => {
    for (const seed of ["a", "b", "c", "0f6c3c4e-1111-4222-8333-944445555666"]) {
      const p = approximatePoint(-23.56, -46.69, seed);
      const d = distanceMeters({ lat: -23.56, lng: -46.69 }, p);
      expect(d).toBeGreaterThanOrEqual(149);
      expect(d).toBeLessThanOrEqual(301);
      expect(approximatePoint(-23.56, -46.69, seed)).toEqual(p);
    }
  });
  it("lista o que falta para publicar", () => {
    const base = { property_type: "apartment", neighborhood_id: "x", geom_public: "p", area_m2: 70, photo_count: 3, price_cents: 1, title: "Título bom aqui", description: "x".repeat(80) };
    expect(missingSteps(base)).toEqual([]);
    expect(missingSteps({ ...base, photo_count: 2, description: "curta" })).toEqual(["fotos", "texto"]);
    expect(missingSteps({ ...base, geom_public: null, price_cents: null })).toEqual(["local", "preco"]);
    expect(nextStep("fotos")).toBe("preco");
    expect(nextStep("revisar")).toBe("revisar");
  });
  it("normaliza endereço para detectar duplicados", () => {
    expect(normalizeAddress("Rua dos Pinheiros", "100", "05422-000")).toBe(normalizeAddress("R. dos Pinheiros", "100", "05422000"));
  });
});

describe("dHash", () => {
  it("é igual para a mesma imagem e diferente para padrões diferentes", () => {
    const ramp = Array.from({ length: 72 }, (_, i) => i % 9);
    const reverse = Array.from({ length: 72 }, (_, i) => 9 - (i % 9));
    expect(dhashFromGray(ramp)).toBe("0000000000000000");
    expect(dhashFromGray(reverse)).toBe("ffffffffffffffff");
    expect(hammingDistance(dhashFromGray(ramp), dhashFromGray(reverse))).toBe(64);
    expect(hammingDistance("00000000000000ff", "0000000000000000")).toBe(8);
  });
});

describe("texto do anúncio sem IA", () => {
  it("monta título e descrição só com os dados informados", async () => {
    const copy = await new TemplateListingCopyProvider().suggest({
      purpose: "sale", propertyType: "apartment", areaM2: 78, bedrooms: 2, suites: 1, bathrooms: 2, parkingSpots: 1,
      amenities: ["Varanda"], neighborhood: "Pinheiros", city: "São Paulo", notes: "Reformado em 2024.",
    });
    expect(copy.source).toBe("template");
    expect(copy.title).toBe("Apartamento com 2 quartos à venda em Pinheiros");
    expect(copy.description).toContain("1 suíte");
    expect(copy.description).toContain("varanda");
    expect(copy.description).toContain("Reformado em 2024.");
    expect(copy.description.length).toBeGreaterThanOrEqual(80);
  });
});
