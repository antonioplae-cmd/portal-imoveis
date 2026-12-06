import { describe, expect, it } from "vitest";
import {
  errorKey, isAdultBirthDate, isFullName, parseLocalDateTime, ratingDisplay, shortName, toLocalInput, visitInputBounds, visitTimeError, VISIT_ERRORS,
} from "@/lib/domain/visits";
import { containsContactInfo } from "@/lib/domain/text";

const now = new Date("2026-12-06T15:00:00Z"); // 12:00 em Brasília

describe("horário da visita", () => {
  it("lê o horário de Brasília do campo", () => {
    expect(parseLocalDateTime("2026-12-08T10:00")?.toISOString()).toBe("2026-12-08T13:00:00.000Z");
    expect(parseLocalDateTime("2026-12-08")).toBeNull();
    expect(toLocalInput(new Date("2026-12-08T13:00:00Z"))).toBe("2026-12-08T10:00");
  });

  it("exige 2 horas de antecedência, até 60 dias, entre 7h e 20h", () => {
    expect(visitTimeError(parseLocalDateTime("2026-12-06T13:30")!, now)).toBe(VISIT_ERRORS.VISIT_TIME);
    expect(visitTimeError(parseLocalDateTime("2026-12-06T14:00")!, now)).toBeNull();
    expect(visitTimeError(parseLocalDateTime("2026-12-07T06:59")!, now)).not.toBeNull();
    expect(visitTimeError(parseLocalDateTime("2026-12-07T07:00")!, now)).toBeNull();
    expect(visitTimeError(parseLocalDateTime("2026-12-07T19:45")!, now)).toBeNull();
    expect(visitTimeError(parseLocalDateTime("2026-12-07T20:00")!, now)).not.toBeNull();
    expect(visitTimeError(parseLocalDateTime("2027-02-10T10:00")!, now)).not.toBeNull();
  });

  it("o mínimo do campo cai num quarto de hora", () => {
    const { min, max } = visitInputBounds(new Date("2026-12-06T15:07:31Z"));
    expect(min).toBe("2026-12-06T14:15");
    expect(max.startsWith("2027-02-04")).toBe(true);
  });
});

describe("dados do visitante", () => {
  it("maioridade e datas válidas", () => {
    expect(isAdultBirthDate("2008-12-06", now)).toBe(true);
    expect(isAdultBirthDate("2008-12-07", now)).toBe(false);
    expect(isAdultBirthDate("1990-02-30", now)).toBe(false);
    expect(isAdultBirthDate("1900-01-01", now)).toBe(false);
  });

  it("nome completo", () => {
    expect(isFullName("Maria Souza")).toBe(true);
    expect(isFullName("João D'Ávila-Neto")).toBe(true);
    expect(isFullName("Maria")).toBe(false);
    expect(isFullName("Maria 123")).toBe(false);
  });

  it("nome curto da avaliação", () => {
    expect(shortName("Maria Souza Lima")).toBe("Maria L.");
    expect(shortName("Maria")).toBe("Maria");
    expect(shortName("  ")).toBe("Visitante");
  });
});

describe("nota e textos", () => {
  it("só mostra a média a partir de 3 avaliações", () => {
    expect(ratingDisplay(4.5, 2)).toBeNull();
    expect(ratingDisplay("4.67", 3)).toEqual({ average: "4,7", reviews: 3 });
    expect(ratingDisplay(null, 0)).toBeNull();
  });

  it("bloqueia telefone, e-mail e links nos textos", () => {
    expect(containsContactInfo("me liga 11 98765-4321")).toBe(true);
    expect(containsContactInfo("fulano@exemplo.com")).toBe(true);
    expect(containsContactInfo("veja wa.me/5511")).toBe(true);
    expect(containsContactInfo("Pontual e educado, recomendo.")).toBe(false);
  });

  it("traduz os erros do banco", () => {
    expect(errorKey("P0001: VISIT_IDENTITY")).toBe("VISIT_IDENTITY");
    expect(errorKey("outra coisa")).toBeNull();
  });
});
