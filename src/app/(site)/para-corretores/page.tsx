import type { Metadata } from "next";
import Link from "next/link";
import { activePlans } from "@/lib/data/subscription";
import { formatPlanPrice } from "@/lib/domain/plans";
import { FounderCounter } from "@/components/plans/FounderCounter";
import { RULES, LISTING_RULES } from "@/config/rules";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: "Para corretores: anuncie sem pagar por lead",
  description: `Anuncie no ${SITE.name} com CRECI conferido, contatos com telefone confirmado, vitrine própria e mensalidade fixa. Sem cobrança por lead.`,
  alternates: { canonical: "/para-corretores" },
};

const STEPS = [
  { title: "Cadastro com CRECI", text: "Você informa o CRECI, envia o documento e uma selfie. A equipe confere na consulta pública do conselho e libera o selo de corretor verificado." },
  { title: "Anúncio em minutos", text: `Fotos, endereço e dados do imóvel. A IA sugere título e descrição, que você edita. Até ${LISTING_RULES.maxPhotos} fotos e um vídeo de até ${LISTING_RULES.videoMaxSeconds} segundos.` },
  { title: "Contatos confirmados", text: "Quem pede contato confirma o celular por código antes. Você recebe nome, telefone e mensagem, e pode contestar um contato que não for real." },
  { title: "Sua vitrine, sem concorrentes", text: "Cada corretor tem uma página só com os próprios imóveis, para mandar no WhatsApp e nas redes. Nenhum anúncio de outro corretor aparece nela." },
];

const FAQ = [
  { q: "Vocês cobram por lead?", a: "Não. A mensalidade é fixa, receba 1 ou 100 contatos. Cancele quando quiser, sem multa." },
  { q: "Como é a ordem dos anúncios na busca?", a: "Anúncios pagos aparecem em faixas identificadas (\"Topo\" e \"Destaque\"), em rodízio. Fora das faixas, a ordem é pela relevância para a busca. Nenhum anúncio de plano menor é escondido." },
  { q: "O que acontece com anúncio desatualizado?", a: `Anúncio que não é confirmado em ${RULES.confirmationDays} dias sai do ar. Você confirma com um clique e recebe um aviso antes.` },
  { q: "Visitas são seguras?", a: "Quem agenda visita confirma a identidade com documento e selfie, e você pode exigir conferência de antecedentes. O endereço exato só aparece depois da visita confirmada pelo proprietário." },
];

export default async function ForBrokersPage() {
  const plans = (await activePlans("broker")).filter((p) => p.price_cents > 0);
  const cheapest = plans.reduce<number | null>((min, p) => (min === null || p.price_cents < min ? p.price_cents : min), null);

  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <p className="text-sm font-medium text-brand-700">Para corretores</p>
      <h1 className="mt-2 max-w-3xl text-4xl font-semibold leading-tight sm:text-5xl">Anuncie sem pagar por lead</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">
        Mensalidade fixa{cheapest ? `, a partir de ${formatPlanPrice(cheapest)}` : ""}, plano grátis para começar, CRECI conferido e contatos com telefone confirmado.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/cadastrar?perfil=corretor" className="rounded-lg bg-brand-900 px-5 py-3 font-semibold text-white hover:bg-brand-800">Criar conta de corretor</Link>
        <Link href="/planos" className="rounded-lg border border-line px-5 py-3 font-semibold hover:bg-surface">Ver planos e preços</Link>
      </div>

      <section className="mt-14" aria-labelledby="como">
        <h2 id="como" className="text-2xl font-semibold">Como funciona</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-xl border border-line p-5">
              <p className="text-sm font-semibold text-brand-700">{i + 1}.</p>
              <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-14 rounded-2xl bg-brand-900 p-8 text-white" aria-labelledby="fundador">
        <h2 id="fundador" className="text-2xl font-semibold">Programa Fundador</h2>
        <p className="mt-2 max-w-2xl text-brand-100">
          Os {RULES.founderSlots} primeiros corretores verificados ganham o plano Destaque grátis por {RULES.founderMonths} meses. O contador abaixo vem do banco de dados.
        </p>
        <div className="mt-5 max-w-md">
          <FounderCounter tone="dark" />
        </div>
      </section>

      <section className="mt-14" aria-labelledby="perguntas">
        <h2 id="perguntas" className="text-2xl font-semibold">Perguntas frequentes</h2>
        <dl className="mt-6 divide-y divide-line rounded-xl border border-line">
          {FAQ.map((f) => (
            <div key={f.q} className="p-5">
              <dt className="font-semibold">{f.q}</dt>
              <dd className="mt-1 text-sm text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm"><Link href="/como-ordenamos" className="text-brand-700 underline">Como ordenamos os anúncios, em detalhe</Link></p>
      </section>
    </div>
  );
}
