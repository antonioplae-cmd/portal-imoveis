/** Regras de negócio configuráveis (valores usados pelo domínio e pela interface). */
export const RULES = {
  /** Dias até o anúncio precisar de nova confirmação de disponibilidade */
  confirmationDays: 30,
  /** Selo de preço */
  priceBadge: {
    minComparables: 5,
    belowRatio: 0.85,
    aboveRatio: 1.15,
  },
  /** Faixas pagas por página de resultados */
  search: {
    pageSize: 24,
    topoPerPage: 3,
    destaquePerPage: 3,
  },
  /** Deslocamento do ponto no mapa quando o endereço exato é ocultado */
  approximateRadiusMeters: 350,
  /** Programa Fundador */
  founderSlots: 100,
  founderMonths: 3,
} as const;
