import { describe, expect, it } from "vitest";
import { assembleResults, totalPages } from "@/lib/domain/ranking";
import type { ListingCard } from "@/lib/domain/types";

function card(id: string, band: ListingCard["active_boost"], relevance = 0): ListingCard {
  return { id, active_boost: band, relevance } as ListingCard;
}

const limits = { topo: 3, destaque: 3 };

describe("assembleResults", () => {
  it("coloca Topo antes de Destaque e da lista geral, com rótulos", () => {
    const sections = assembleResults({
      topo: [card("t1", "topo")],
      destaque: [card("d1", "destaque")],
      organic: [card("o1", "none")],
      limits,
    });
    expect(sections.map((s) => s.band)).toEqual(["topo", "destaque", "standard"]);
    expect(sections.map((s) => s.label)).toEqual(["Topo", "Destaque", "Todos os anúncios"]);
  });

  it("respeita o limite de anúncios pagos por página", () => {
    const topo = ["a", "b", "c", "d", "e"].map((id) => card(id, "topo"));
    const [first] = assembleResults({ topo, destaque: [], organic: [], limits });
    expect(first.items).toHaveLength(3);
  });

  it("ordena cada faixa pela relevância da busca", () => {
    const [first] = assembleResults({
      topo: [card("baixa", "topo", 0.1), card("alta", "topo", 0.9), card("media", "topo", 0.5)],
      destaque: [],
      organic: [],
      limits,
    });
    expect(first.items.map((i) => i.id)).toEqual(["alta", "media", "baixa"]);
  });

  it("não repete na lista geral o que já apareceu numa faixa da mesma página", () => {
    const sections = assembleResults({
      topo: [card("x", "topo")],
      destaque: [],
      organic: [card("x", "topo"), card("y", "none")],
      limits,
    });
    const standard = sections.find((s) => s.band === "standard")!;
    expect(standard.items.map((i) => i.id)).toEqual(["y"]);
  });

  it("nunca esconde anúncios de planos menores: a lista geral mantém todos os não pagos, na ordem recebida", () => {
    const organic = [card("p1", "none", 0.2), card("p2", "home", 0.9), card("p3", "none", 0.5)];
    const sections = assembleResults({ topo: [], destaque: [], organic, limits });
    expect(sections).toHaveLength(1);
    expect(sections[0].items.map((i) => i.id)).toEqual(["p1", "p2", "p3"]);
    expect(sections[0].label).toBe("Anúncios");
  });

  it("ignora itens que chegaram na faixa errada", () => {
    const [first] = assembleResults({ topo: [card("d", "destaque"), card("t", "topo")], destaque: [], organic: [], limits });
    expect(first.items.map((i) => i.id)).toEqual(["t"]);
  });

  it("devolve lista vazia quando não há resultados", () => {
    expect(assembleResults({ topo: [], destaque: [], organic: [], limits })).toEqual([]);
  });
});

describe("totalPages", () => {
  it("calcula páginas com mínimo de 1", () => {
    expect(totalPages(0, 24)).toBe(1);
    expect(totalPages(24, 24)).toBe(1);
    expect(totalPages(25, 24)).toBe(2);
  });
});
