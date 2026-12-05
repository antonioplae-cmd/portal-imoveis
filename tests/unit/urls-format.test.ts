import { describe, expect, it } from "vitest";
import { idFromSlug, listingSlug, vitrineListingUrl } from "@/lib/urls";
import { formatBRL, formatBRLShort, slugify } from "@/lib/format";

const listing = {
  id: "df63556a-4ca3-49d7-98bd-d5bb5f2d546e",
  property_type: "apartment" as const,
  bedrooms: 3,
  neighborhood_name: "Vila Mariana",
  purpose: "sale" as const,
};

describe("URLs de imóvel", () => {
  it("gera slug legível com o id no final", () => {
    expect(listingSlug(listing)).toBe("apartamento-3-quartos-venda-vila-mariana-df63556a-4ca3-49d7-98bd-d5bb5f2d546e");
  });

  it("recupera o id de qualquer slug", () => {
    expect(idFromSlug(listingSlug(listing))).toBe(listing.id);
    expect(idFromSlug("x-DF63556A-4CA3-49D7-98BD-D5BB5F2D546E")).toBe(listing.id);
    expect(idFromSlug("sem-id")).toBeNull();
  });

  it("link de vitrine fica dentro da página do corretor", () => {
    expect(vitrineListingUrl("exemplo-ana", listing)).toMatch(/^\/c\/exemplo-ana\/apartamento-/);
  });
});

describe("formatação", () => {
  it("formata reais a partir de centavos", () => {
    expect(formatBRL(125_000_000).replace(/\s/g, " ")).toBe("R$ 1.250.000");
    expect(formatBRLShort(125_000_000)).toBe("R$ 1,3 mi");
    expect(formatBRLShort(85_000_000)).toBe("R$ 850 mil");
  });

  it("slugify remove acentos", () => {
    expect(slugify("Tatuapé & Mooca")).toBe("tatuape-mooca");
  });
});
