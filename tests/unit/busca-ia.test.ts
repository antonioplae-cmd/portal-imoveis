import { describe, expect, it } from "vitest";
import { intentToFilters, parseKeywords, parseMoney, sanitizeIntent, type SearchContext } from "@/lib/search/intent";
import { parseSearchParams, toSearchParams } from "@/lib/search/params";

const ctx: SearchContext = {
  cities: [
    { slug: "sao-paulo", name: "São Paulo", uf: "SP" },
    { slug: "campinas", name: "Campinas", uf: "SP" },
  ],
  neighborhoodsByCity: {
    "sao-paulo": [
      { slug: "pinheiros", name: "Pinheiros" },
      { slug: "perdizes", name: "Perdizes" },
      { slug: "vila-mariana", name: "Vila Mariana" },
    ],
    campinas: [{ slug: "cambui", name: "Cambuí" }],
  },
  defaultCity: "sao-paulo",
};

describe("parseMoney", () => {
  it("entende mil, milhão e números com ponto", () => {
    expect(parseMoney("900", "mil", "sale")).toBe(900_000);
    expect(parseMoney("1,2", "milhao", "sale")).toBe(1_200_000);
    expect(parseMoney("1.200.000", undefined, "sale")).toBe(1_200_000);
    expect(parseMoney("3.500", undefined, "rent")).toBe(3_500);
  });
  it("número pequeno numa compra vira milhares; no aluguel não", () => {
    expect(parseMoney("800", undefined, "sale")).toBe(800_000);
    expect(parseMoney("800", undefined, "rent")).toBe(800);
  });
});

describe("leitor de palavras-chave (sem IA)", () => {
  it("lê o pedido completo do exemplo", () => {
    const i = parseKeywords("Apê de 3 quartos em Pinheiros ou Perdizes, até 1 milhão, com varanda, perto do metrô e que aceite pet", ctx);
    expect(i).toMatchObject({
      city: "sao-paulo",
      neighborhoods: ["pinheiros", "perdizes"],
      types: ["apartment"],
      bedroomsMin: 3,
      priceMax: 1_000_000,
      source: "keywords",
    });
    expect(i.prefs).toEqual(expect.arrayContaining(["varanda", "pet", "metrô"]));
    // No leitor simples, comodidades nunca excluem: viram preferências
    expect(i.amenities).toEqual([]);
  });

  it("aluguel, número por extenso, vagas e área", () => {
    const i = parseKeywords("quero alugar casa com dois quartos, 2 vagas, pelo menos 120 m2, até 5 mil", ctx);
    expect(i).toMatchObject({ purpose: "rent", types: ["house"], bedroomsMin: 2, parkingMin: 2, areaMin: 120, priceMax: 5000 });
  });

  it("faixa de preço com a unidade só no fim", () => {
    const i = parseKeywords("apartamento entre 500 e 700 mil na Vila Mariana", ctx);
    expect(i).toMatchObject({ priceMin: 500_000, priceMax: 700_000, neighborhoods: ["vila-mariana"] });
  });

  it("não confunde quartos com preço", () => {
    const i = parseKeywords("até 3 quartos", ctx);
    expect(i.priceMax).toBeUndefined();
    expect(i.bedroomsMin).toBe(3);
  });

  it("casa em condomínio não conta como casa, e bairro de outra cidade muda a cidade", () => {
    const i = parseKeywords("casa em condomínio no Cambuí, direto com o proprietário", ctx);
    expect(i).toMatchObject({ city: "campinas", neighborhoods: ["cambui"], types: ["condo_house"], advertiserKind: "owner" });
  });
});

describe("validação do que a IA devolve", () => {
  it("descarta cidade, bairro, tipo e comodidade que não existem e valores fora de faixa", () => {
    const i = sanitizeIntent(
      {
        purpose: "comprar",
        city: "rio-de-janeiro",
        neighborhoods: ["pinheiros", "copacabana", "cambui"],
        types: ["apartment", "castelo"],
        priceMin: 2_000_000,
        priceMax: 500_000,
        bedroomsMin: 40,
        amenities: ["Piscina", "Heliponto"],
        prefs: ["Metrô!", "x", "sol da manhã, vista"],
        notSearchable: ["perto da escola do meu filho"],
      },
      ctx,
      "ai",
    );
    expect(i.purpose).toBeUndefined();
    expect(i.city).toBe("sao-paulo");
    expect(i.neighborhoods).toEqual(["pinheiros"]);
    expect(i.types).toEqual(["apartment"]);
    expect([i.priceMin, i.priceMax]).toEqual([500_000, 2_000_000]);
    expect(i.bedroomsMin).toBeUndefined();
    expect(i.amenities).toEqual(["Piscina"]);
    expect(i.prefs).toEqual(["metrô", "sol da manhã vista"]);
    expect(i.notSearchable).toEqual(["perto da escola do meu filho"]);
  });

  it("vira URL e volta igual", () => {
    const i = sanitizeIntent({ purpose: "rent", neighborhoods: ["perdizes"], amenities: ["Pet friendly", "Próximo ao metrô"], prefs: ["silencioso"] }, ctx, "ai");
    const f = intentToFilters(i, "  apê   tranquilo em Perdizes ");
    const back = parseSearchParams(Object.fromEntries(toSearchParams(f)));
    expect(back).toMatchObject({
      purpose: "rent",
      neighborhoods: ["perdizes"],
      amenities: ["Pet friendly", "Próximo ao metrô"],
      prefs: ["silencioso"],
      request: "apê tranquilo em Perdizes",
    });
  });

  it("URL com comodidade inventada ou preferência com vírgula é limpa", () => {
    const f = parseSearchParams({ comodidades: "piscina,heliponto", prefs: "metrô,<b>vista</b>" });
    expect(f.amenities).toEqual(["Piscina"]);
    expect(f.prefs).toEqual(["metrô", "b vista b"]);
  });
});
