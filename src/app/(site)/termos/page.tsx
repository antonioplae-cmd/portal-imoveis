import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc } from "@/components/legal/LegalDoc";
import { LEGAL } from "@/config/legal";
import { RULES } from "@/config/rules";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: "Termos de uso",
  description: `Regras de uso do ${SITE.name} para quem busca, anuncia e assina.`,
  alternates: { canonical: "/termos" },
};

export default function TermsPage() {
  return (
    <LegalDoc title="Termos de uso">
      <p>
        Estes termos regem o uso do {SITE.name} ({SITE.url}), mantido por {LEGAL.companyName}, CNPJ {LEGAL.cnpj}, com sede em {LEGAL.address}
        (&quot;nós&quot;). Ao criar uma conta ou usar o site, você concorda com estes termos e com a{" "}
        <Link href="/privacidade" className="underline">Política de privacidade</Link>.
      </p>

      <h2>1. O que o {SITE.name} é</h2>
      <p>
        Um portal de anúncios de imóveis para venda e aluguel. Aproximamos quem procura um imóvel de quem anuncia: corretores com CRECI,
        imobiliárias e proprietários. <strong>Não somos imobiliária nem corretores</strong>, não participamos da negociação, não recebemos
        sinal, aluguel ou preço do imóvel e não damos garantia sobre o negócio fechado entre as partes.
      </p>

      <h2>2. Conta</h2>
      <ul>
        <li>Você precisa ter 18 anos ou mais e informar dados verdadeiros.</li>
        <li>A conta é pessoal. Guarde sua senha; ações feitas com ela são de sua responsabilidade.</li>
        <li>Algumas funções exigem confirmar o celular por código, a identidade (documento e selfie) ou o registro no CRECI.</li>
        <li>
          Você pode excluir a conta a qualquer momento em <Link href="/conta/privacidade" className="underline">Conta › Privacidade e dados</Link>.
        </li>
      </ul>

      <h2>3. Regras para anunciantes</h2>
      <ul>
        <li>Corretores declaram ter CRECI ativo e conferimos o registro antes de liberar o selo de verificado. Proprietários declaram ser donos do imóvel ou ter autorização para anunciar.</li>
        <li>O anúncio deve ser de um imóvel real e disponível, com fotos do próprio imóvel, preço verdadeiro e endereço correto.</li>
        <li>Anúncios precisam ser confirmados a cada {RULES.confirmationDays} dias; os não confirmados saem do ar.</li>
        <li>Não é permitido: anúncio duplicado do mesmo imóvel, telefone ou link no texto e nas fotos, preço fictício para atrair contato, conteúdo discriminatório ou ofensivo.</li>
        <li>Textos sugeridos pela inteligência artificial são um rascunho: o anunciante revisa e responde pelo que publica.</li>
        <li>O anunciante trata os dados dos contatos que recebe apenas para responder sobre o imóvel, conforme a LGPD, e responde por esse uso.</li>
      </ul>

      <h2>4. Moderação</h2>
      <p>
        Podemos pausar ou remover anúncios e suspender contas que descumpram estes termos ou a lei, por denúncia ou por verificação nossa.
        O anunciante recebe o motivo e pode corrigir o anúncio. Contas suspensas podem pedir revisão pelo e-mail {LEGAL.supportEmail}.
      </p>

      <h2>5. Contatos (leads)</h2>
      <p>
        Quem pede contato confirma o celular por código. Não cobramos por contato recebido. O anunciante pode contestar um contato que
        não corresponda a uma pessoa real; a equipe analisa e responde.
      </p>

      <h2>6. Visitas</h2>
      <p>
        O pedido de visita depende de confirmação de identidade e, quando o anunciante exigir, de conferência de antecedentes. O endereço
        exato só é mostrado depois da visita confirmada. A conferência é um filtro de segurança e não garante a conduta de nenhuma das partes.
      </p>

      <h2>7. Planos e pagamentos</h2>
      <ul>
        <li>Planos pagos são mensais, cobrados antecipadamente por cartão, boleto ou Pix, por meio do processador de pagamentos.</li>
        <li>Você pode cancelar quando quiser, sem multa. O plano continua até o fim do período já pago e não é renovado.</li>
        <li>Destaques compram exposição em faixas identificadas, conforme <Link href="/como-ordenamos" className="underline">Como ordenamos os anúncios</Link>. Não garantimos quantidade de contatos ou de vendas.</li>
        <li>Em contratação pela internet, você pode desistir em até 7 dias da primeira cobrança, com devolução do valor (art. 49 do Código de Defesa do Consumidor). [REVISAR: aplicação a anunciantes profissionais]</li>
        <li>Mudanças de preço valem só a partir do período seguinte e são avisadas por e-mail com antecedência mínima de 30 dias.</li>
      </ul>

      <h2>8. Informações de preço e investimento</h2>
      <p>
        Selos de preço, médias por bairro e alertas para investidores são estimativas feitas com os preços anunciados no site. Não são
        avaliação do imóvel, laudo nem recomendação de investimento.
      </p>

      <h2>9. Conteúdo do anunciante</h2>
      <p>
        O anunciante mantém os direitos sobre fotos, vídeos e textos que envia e nos autoriza, sem custo, a exibi-los no site, nas páginas
        de cidade e bairro, na vitrine do corretor, no feed de vídeos e em buscadores enquanto o anúncio estiver no ar. O anunciante declara
        ter direito de uso sobre esse conteúdo.
      </p>

      <h2>10. Responsabilidade</h2>
      <p>
        Respondemos pelo funcionamento do site e pelo tratamento dos dados que fazemos. Não respondemos pelas informações publicadas por
        anunciantes, pela negociação entre as partes nem por indisponibilidades causadas por terceiros, ressalvados os direitos do consumidor
        previstos em lei. [REVISAR]
      </p>

      <h2>11. Mudanças nestes termos</h2>
      <p>
        Quando mudarmos estes termos de forma relevante, avisaremos por e-mail ou no site antes de a mudança valer, e o novo aceite fica
        registrado com a versão do texto.
      </p>

      <h2>12. Lei e foro</h2>
      <p>
        Vale a lei brasileira. Fica eleito o foro de {LEGAL.forum}, ressalvado o direito do consumidor de propor ação no foro do seu domicílio.
      </p>

      <h2>Contato</h2>
      <p>{LEGAL.supportEmail}</p>
    </LegalDoc>
  );
}
