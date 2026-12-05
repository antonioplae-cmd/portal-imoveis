import { describe, expect, it } from "vitest";
import { parseSearchParams, toDbFilters, toSearchParams } from "@/lib/search/params";

describe("parseSearchParams", () => {
  it("usa padrões seguros quando a URL está vazia", () => {
    const f = parseSearchParams({});
    expect(f).toMatchObject({ city: "sao-paulo", purpose: "sale", types: [], neighborhoods: [], sort: "relevancia", page: 1 });
  });

  it("lê finalidade, tipos, bairros e números", () => {
    const f = parseSearchParams({
      cidade: "campinas",
      finalidade: "aluguel",
      tipo: "apartamento,casa",
      bairro: ["cambui", "taquaral"],
      preco_min: "2.000",
      preco_max: "5000",
      quartos: "2",
      vagas: "1",
      ordem: "menor-preco",
      pagina: "3",
    });
    expect(f).toMatchObject({
      city: "campinas",
      purpose: "rent",
      types: ["apartment", "house"],
      neighborhoods: ["cambui", "taquaral"],
      priceMin: 2000,
      priceMax: 5000,
      bedroomsMin: 2,
      parkingMin: 1,
      sort: "menor-preco",
      page: 3,
    });
  });

  it("descarta valores inválidos ou maliciosos", () => {
    const f = parseSearchParams({
      cidade: "'; drop table--",
      tipo: "nave-espacial",
      bairro: "../../etc",
      ordem: "price; delete",
      pagina: "-5",
      quartos: "999",
    });
    expect(f.city).toBe("sao-paulo");
    expect(f.types).toEqual([]);
    expect(f.neighborhoods).toEqual([]);
    expect(f.sort).toBe("relevancia");
    expect(f.page).toBe(1);
    expect(f.bedroomsMin).toBeUndefined();
  });

  it("inverte faixas de preço e área trocadas", () => {
    const f = parseSearchParams({ preco_min: "900000", preco_max: "300000", area_min: "200", area_max: "50" });
    expect([f.priceMin, f.priceMax]).toEqual([300000, 900000]);
    expect([f.areaMin, f.areaMax]).toEqual([50, 200]);
  });

  it("aceita só retângulos de mapa válidos", () => {
    expect(parseSearchParams({ area: "-46.7,-23.6,-46.6,-23.5" }).bbox).toEqual([-46.7, -23.6, -46.6, -23.5]);
    expect(parseSearchParams({ area: "-46.6,-23.5,-46.7,-23.6" }).bbox).toBeUndefined();
    expect(parseSearchParams({ area: "1,2,3" }).bbox).toBeUndefined();
    expect(parseSearchParams({ area: "0,0,500,10" }).bbox).toBeUndefined();
  });

  it("filtra por tipo de anunciante", () => {
    expect(parseSearchParams({ anunciante: "proprietario" }).advertiserKind).toBe("owner");
    expect(parseSearchParams({ anunciante: "corretor" }).advertiserKind).toBe("broker");
    expect(parseSearchParams({ anunciante: "outro" }).advertiserKind).toBeUndefined();
  });
});

describe("toDbFilters", () => {
  it("converte preços para centavos e omite filtros vazios", () => {
    const f = parseSearchParams({ preco_max: "500000", quartos: "3" });
    expect(toDbFilters(f)).toEqual({ city: "sao-paulo", purpose: "sale", price_max: 50_000_000, bedrooms_min: 3 });
  });
});

describe("toSearchParams", () => {
  it("faz o caminho de volta para a URL", () => {
    const original = { cidade: "sao-paulo", finalidade: "aluguel", tipo: "studio", quartos: "1", ordem: "recentes", pagina: "2" };
    const again = parseSearchParams(Object.fromEntries(toSearchParams(parseSearchParams(original))));
    expect(again).toEqual(parseSearchParams(original));
  });
});
