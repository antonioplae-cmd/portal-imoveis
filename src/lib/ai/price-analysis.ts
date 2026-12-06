import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { formatArea, formatBRL } from "@/lib/format";

/**
 * Análise de preço por IA (planos Investidor e Profissional).
 * A IA só explica números que o site já calculou e sugere perguntas para o anunciante.
 * Não recomenda compra e não inventa fatos sobre o imóvel.
 */
export type PriceFacts = {
  typeLabel: string;
  purpose: "sale" | "rent";
  neighborhood: string;
  city: string;
  areaM2: number;
  bedrooms: number;
  priceCents: number;
  pricePerM2: number;
  medianPerM2: number;
  p25PerM2: number | null;
  p75PerM2: number | null;
  comparables: number;
  diffPct: number;
  condoFeeCents: number | null;
  amenities: string[];
  daysListed: number | null;
};

export type PriceAnalysis = { summary: string; reasons: string[]; questions: string[]; source: "ai" | "template" };

const Schema = z.object({
  summary: z.string().describe("2 a 4 frases explicando o que os números mostram"),
  reasons: z.array(z.string()).describe("3 a 5 motivos possíveis para a diferença de preço, como hipóteses"),
  questions: z.array(z.string()).describe("3 a 5 perguntas para fazer ao anunciante antes de decidir"),
});

const money = (cents: number) => formatBRL(Math.round(cents));

function factsText(f: PriceFacts): string {
  return [
    `Imóvel: ${f.typeLabel}, ${f.bedrooms} quartos, ${formatArea(f.areaM2)}, ${f.purpose === "rent" ? "aluguel" : "venda"}, bairro ${f.neighborhood}, ${f.city}`,
    `Preço pedido: ${money(f.priceCents)}${f.purpose === "rent" ? " por mês" : ""}`,
    `Preço por m²: ${money(f.pricePerM2 * 100)}`,
    `Mediana do preço por m² de ${f.comparables} anúncios parecidos ativos no bairro: ${money(f.medianPerM2 * 100)}`,
    f.p25PerM2 != null && f.p75PerM2 != null ? `Metade dos comparáveis fica entre ${money(f.p25PerM2 * 100)} e ${money(f.p75PerM2 * 100)} por m²` : null,
    `Diferença para a mediana: ${f.diffPct.toLocaleString("pt-BR")}%`,
    f.condoFeeCents ? `Condomínio: ${money(f.condoFeeCents)}` : null,
    f.amenities.length ? `Itens informados: ${f.amenities.join(", ")}` : null,
    f.daysListed != null ? `Anunciado há ${f.daysListed} dias` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

const SYSTEM = `Você ajuda investidores a entender a análise de preço de um imóvel anunciado num portal brasileiro. Escreva em português do Brasil, em tom claro e sóbrio.

Regras:
- Use só os números e fatos fornecidos. Não invente características, estado do imóvel, vizinhança, valorização futura nem rentabilidade.
- Os números vêm de preços PEDIDOS em anúncios ativos do site, não de vendas fechadas. Deixe isso claro quando relevante.
- Não recomende comprar, alugar ou investir, e não diga que é "boa oportunidade" ou "bom negócio". Explique, levante hipóteses e sugira o que conferir.
- Motivos possíveis são hipóteses ("pode ser", "vale conferir"), como estado de conservação, andar, documentação, condomínio alto, erro no anúncio.
- Perguntas devem ser objetivas e úteis para falar com o anunciante.`;

class AnthropicPriceAnalyst {
  private client = new Anthropic({ timeout: 45_000, maxRetries: 1 });
  async analyze(f: PriceFacts): Promise<PriceAnalysis> {
    const response = await this.client.messages.parse({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: 3000,
      system: SYSTEM,
      messages: [{ role: "user", content: `${factsText(f)}\n\nEscreva a análise.` }],
      output_config: { effort: "low", format: zodOutputFormat(Schema) },
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error(`Resposta da IA sem análise (${response.stop_reason})`);
    const o = response.parsed_output;
    return { summary: o.summary.trim(), reasons: o.reasons.slice(0, 5), questions: o.questions.slice(0, 5), source: "ai" };
  }
}

/** Sem IA: texto montado com os mesmos números (previsível, usado nos testes) */
export function templateAnalysis(f: PriceFacts): PriceAnalysis {
  const dir = f.diffPct < 0 ? "abaixo" : "acima";
  return {
    summary:
      `O preço pedido equivale a ${money(f.pricePerM2 * 100)} por m², ${Math.abs(f.diffPct).toLocaleString("pt-BR")}% ${dir} da mediana ` +
      `de ${f.comparables} anúncios parecidos em ${f.neighborhood} (${money(f.medianPerM2 * 100)} por m²). ` +
      "A comparação usa preços pedidos em anúncios ativos, não valores de vendas fechadas.",
    reasons: [
      "Estado de conservação ou necessidade de reforma",
      "Andar, posição do sol, vista ou barulho da rua",
      "Situação da documentação ou do financiamento",
      "Condomínio ou IPTU acima da média",
      "Vendedor com pressa ou erro no preço do anúncio",
    ],
    questions: [
      "O imóvel precisa de alguma reforma?",
      "A documentação está regularizada e aceita financiamento?",
      "Qual o valor atual do condomínio e do IPTU, e há alguma cobrança extra prevista?",
      "Há quanto tempo o imóvel está à venda e o preço já mudou?",
      "Existe alguma dívida ou pendência ligada ao imóvel?",
    ],
    source: "template",
  };
}

export async function analyzePrice(f: PriceFacts): Promise<PriceAnalysis> {
  const useAi = (process.env.AI_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? "anthropic" : "template")) === "anthropic";
  if (!useAi) return templateAnalysis(f);
  try {
    return await new AnthropicPriceAnalyst().analyze(f);
  } catch (err) {
    console.error("[analise-preco] falha na IA, usando texto montado:", err instanceof Error ? err.message : err);
    return templateAnalysis(f);
  }
}
