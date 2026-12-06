import { describe, expect, it } from "vitest";
import { bedroomBucket, bucketLabel, estimatedRange, priceBadge } from "@/lib/domain/price-badge";
import { opportunityQuery, parseOpportunityParams } from "@/lib/investor/params";
import { describeSearch } from "@/lib/search/describe";
import { parseSearchParams } from "@/lib/search/params";
import { RULES } from "@/config/rules";

const base = { comparables: 8, medianPerM2: 10000 };

describe("selo de preço", () => {
  it("usa os limites de 0,85 e 1,15 (exclusivos)", () => {
    expect(priceBadge({ ...base, ratio: 0.84 })?.kind).toBe("below");
    expect(priceBadge({ ...base, ratio: 0.85 })?.kind).toBe("average");
    expect(priceBadge({ ...base, ratio: 1 })?.kind).toBe("average");
    expect(priceBadge({ ...base, ratio: 1.15 })?.kind).toBe("average");
    expect(priceBadge({ ...base, ratio: 1.16 })?.kind).toBe("above");
  });

  it("sem 5 comparáveis não há selo", () => {
    expect(RULES.priceBadge.minComparables).toBe(5);
    expect(priceBadge({ ...base, comparables: 4, ratio: 0.5 })).toBeNull();
    expect(priceBadge({ ...base, comparables: 5, ratio: 0.5 })?.kind).toBe("below");
    expect(priceBadge({ ratio: null, comparables: 10, medianPerM2: 1 })).toBeNull();
    expect(priceBadge({ ...base, ratio: 0 })).toBeNull();
  });

  it("calcula a diferença em % com uma casa", () => {
    const b = priceBadge({ ...base, ratio: 0.8234 })!;
    expect(b.diffPct).toBe(-17.7);
    expect(b.label).toBe("Abaixo da média");
    expect(b.medianPerM2).toBe(10000);
  });

  it("faixas de quartos iguais às do banco", () => {
    expect([0, 1, 2, 3, 4, 7].map(bedroomBucket)).toEqual(["0-1", "0-1", "2", "3", "4+", "4+"]);
    expect(bucketLabel(1)).toBe("até 1 quarto");
    expect(bucketLabel(3)).toBe("3 quartos");
    expect(bucketLabel(5)).toBe("4 quartos ou mais");
  });

  it("faixa estimada = p25 e p75 do m² vezes a área", () => {
    expect(estimatedRange(80, 9000, 11000.4)).toEqual([720000, 880032]);
    expect(estimatedRange(80, null, 11000)).toBeNull();
    expect(estimatedRange(0, 9000, 11000)).toBeNull();
  });
});

describe("filtros de oportunidades", () => {
  const cities = ["sao-paulo", "campinas"];

  it("valores padrão e cidade desconhecida", () => {
    const f = parseOpportunityParams({ cidade: "marte" }, cities);
    expect(f).toEqual({ city: "sao-paulo", purpose: "sale", types: [], minDiscount: 15, page: 1 });
  });

  it("aceita desconto entre 5 e 60 e limita a página", () => {
    expect(parseOpportunityParams({ desconto: "25" }, cities).minDiscount).toBe(25);
    expect(parseOpportunityParams({ desconto: "3" }, cities).minDiscount).toBe(15);
    expect(parseOpportunityParams({ desconto: "90" }, cities).minDiscount).toBe(15);
    expect(parseOpportunityParams({ pagina: "9999" }, cities).page).toBe(200);
    expect(parseOpportunityParams({ pagina: "-2" }, cities).page).toBe(1);
  });

  it("ida e volta pela URL", () => {
    const f = parseOpportunityParams({ cidade: "campinas", finalidade: "aluguel", tipo: "casa", desconto: "20", pagina: "2" }, cities);
    expect(f.types).toEqual(["house"]);
    const again = parseOpportunityParams(Object.fromEntries(new URLSearchParams(opportunityQuery(f))), cities);
    expect(again).toEqual(f);
    expect(opportunityQuery(f, 1)).not.toContain("pagina");
  });
});

describe("nome da busca salva", () => {
  it("descreve tipo, bairros, quartos e preço", () => {
    const f = parseSearchParams({ cidade: "sao-paulo", tipo: "apartamento", bairro: ["pinheiros", "perdizes"], quartos: "3", preco_max: "1000000" });
    const name = describeSearch(f, "São Paulo", { pinheiros: "Pinheiros", perdizes: "Perdizes" });
    expect(name).toMatch(/^Apartamentos à venda em Pinheiros, Perdizes, 3\+ quartos, até R\$ 1/);
  });

  it("sem bairro usa a cidade; aluguel e comodidades", () => {
    const f = parseSearchParams({ cidade: "campinas", finalidade: "aluguel", comodidades: "piscina" });
    const name = describeSearch(f, "Campinas", {});
    expect(name).toContain("Imóveis para alugar em Campinas");
    expect(name.length).toBeLessThanOrEqual(140);
  });
});
