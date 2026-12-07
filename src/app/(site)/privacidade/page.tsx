import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc } from "@/components/legal/LegalDoc";
import { LEGAL } from "@/config/legal";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: "Política de privacidade (LGPD)",
  description: `Quais dados o ${SITE.name} trata, para quê, com quem compartilha, por quanto tempo e como exercer seus direitos.`,
  alternates: { canonical: "/privacidade" },
};

const DATA: { what: string; why: string; basis: string }[] = [
  { what: "Nome, e-mail e senha (guardada cifrada)", why: "Criar e manter a conta, entrar no site, avisos sobre a conta", basis: "Execução de contrato (art. 7º, V)" },
  { what: "Celular confirmado por código", why: "Evitar contatos falsos, entregar o contato ao anunciante escolhido", basis: "Execução de contrato e consentimento para o contato (art. 7º, I e V)" },
  { what: "Celular do anunciante, para avisos pelo WhatsApp", why: "Avisar sobre contatos novos, pedidos de visita e anúncios perto de sair do ar, só para quem liga os avisos", basis: "Consentimento (art. 7º, I), revogável a qualquer momento" },
  { what: "Mensagem e dados enviados no pedido de contato", why: "Repassar ao anunciante do imóvel, e só a ele", basis: "Consentimento (art. 7º, I)" },
  { what: "CRECI, documento e selfie de corretores", why: "Conferir o registro e evitar contas falsas", basis: "Legítimo interesse e prevenção à fraude (art. 7º, IX; art. 11, II, g)" },
  { what: "Nome, data de nascimento, CPF (guardado só como código irreversível), documento e selfie de quem agenda visita", why: "Confirmar a identidade antes de liberar o endereço e a visita", basis: "Prevenção à fraude e segurança (art. 11, II, g) e consentimento" },
  { what: "Resultado da conferência de antecedentes", why: "Segurança da visita, quando o anunciante exige", basis: "Consentimento específico (art. 7º, I) [REVISAR]" },
  { what: "Anúncios: endereço, fotos, vídeo, dados do proprietário informados pelo anunciante", why: "Publicar o anúncio; o endereço exato só aparece quando o anunciante permite ou após a visita confirmada", basis: "Execução de contrato" },
  { what: "Assinatura e pagamentos (sem número de cartão, que fica com o processador)", why: "Cobrança e obrigações fiscais", basis: "Execução de contrato e obrigação legal (art. 7º, II e V)" },
  { what: "Favoritos, buscas salvas e alertas", why: "Mostrar e avisar sobre imóveis do seu interesse", basis: "Execução de contrato" },
  { what: "Contagem de visualizações e compartilhamentos (identificador aleatório do navegador, sem nome)", why: "Estatísticas para o anunciante", basis: "Legítimo interesse (art. 7º, IX)" },
  { what: "Endereço IP (guardado só como código irreversível) e navegador", why: "Limitar tentativas abusivas, registrar consentimentos, segurança", basis: "Legítimo interesse e obrigação de guarda de registros de acesso (Marco Civil, art. 15)" },
];

const VENDORS: { who: string; what: string; where: string }[] = [
  { who: "Supabase", what: "Banco de dados, contas e arquivos", where: "[REGIÃO DO PROJETO, ex.: São Paulo]" },
  { who: "Vercel", what: "Hospedagem do site", where: "Estados Unidos e outros países" },
  { who: "Asaas", what: "Cobrança e pagamentos", where: "Brasil" },
  { who: "Anthropic", what: "Inteligência artificial: textos de anúncio e leitura da busca em linguagem natural. Não enviamos nome, telefone ou documentos.", where: "Estados Unidos" },
  { who: "Resend", what: "Envio de e-mails", where: "Estados Unidos" },
  { who: "Meta (WhatsApp Business)", what: "Envio do código de confirmação do celular e, para quem autoriza, de avisos aos anunciantes", where: "Estados Unidos e outros países" },
  { who: "[PROVEDOR DE ANTECEDENTES]", what: "Conferência de antecedentes, quando exigida", where: "Brasil" },
  { who: "OpenStreetMap", what: "Imagens do mapa (o seu navegador baixa direto deles)", where: "Reino Unido e outros países" },
  { who: "ViaCEP", what: "Busca de endereço pelo CEP no cadastro de anúncio", where: "Brasil" },
];

export default function PrivacyPage() {
  return (
    <LegalDoc title="Política de privacidade">
      <p>
        Esta política explica como o {SITE.name} trata dados pessoais, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018, LGPD).
      </p>

      <h2>1. Quem é o controlador</h2>
      <p>
        {LEGAL.companyName}, CNPJ {LEGAL.cnpj}, {LEGAL.address}. Encarregado pelo tratamento de dados (art. 41): {LEGAL.dpoName},{" "}
        <a href={`mailto:${LEGAL.dpoEmail}`} className="underline">{LEGAL.dpoEmail}</a>.
      </p>
      <p>
        Corretores, imobiliárias e proprietários que recebem seus contatos passam a ser controladores desses dados para responder sobre o imóvel.
      </p>

      <h2>2. Quais dados, para quê e com qual base legal</h2>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr><th>Dado</th><th>Para quê</th><th>Base legal</th></tr>
          </thead>
          <tbody>
            {DATA.map((d) => (
              <tr key={d.what}><td>{d.what}</td><td>{d.why}</td><td>{d.basis}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Não vendemos dados pessoais e não os usamos para publicidade de terceiros.</p>

      <h2>3. Com quem compartilhamos</h2>
      <ul>
        <li><strong>Anunciante do imóvel:</strong> recebe nome, celular e mensagem quando você pede contato, e seu nome quando você agenda visita. Não recebe seus documentos.</li>
        <li><strong>Proprietário do imóvel:</strong> quando aprova visitas, vê o nome de quem vai visitar e a data.</li>
        <li><strong>Fornecedores</strong> que tratam dados em nosso nome, só para o serviço contratado:</li>
      </ul>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr><th>Fornecedor</th><th>Serviço</th><th>Onde</th></tr>
          </thead>
          <tbody>
            {VENDORS.map((v) => (
              <tr key={v.who}><td>{v.who}</td><td>{v.what}</td><td>{v.where}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul>
        <li><strong>Autoridades</strong>, quando a lei ou uma ordem judicial exigir.</li>
      </ul>

      <h2>4. Transferência internacional</h2>
      <p>
        Alguns fornecedores ficam fora do Brasil. A transferência se apoia em cláusulas contratuais de proteção de dados oferecidas por esses
        fornecedores (art. 33 da LGPD). [REVISAR: cláusulas-padrão da ANPD, Resolução CD/ANPD nº 19/2024]
      </p>

      <h2>5. Por quanto tempo guardamos</h2>
      <ul>
        <li>Dados da conta, anúncios, favoritos e verificações: enquanto a conta existir.</li>
        <li>Conferência de antecedentes: vale por prazo limitado e depois precisa ser refeita.</li>
        <li>Códigos de confirmação e contadores de tentativas: poucos dias.</li>
        <li>Registros de acesso: 6 meses (Marco Civil da Internet, art. 15). [REVISAR: hoje esses registros ficam na Vercel e no Supabase, com o prazo do plano contratado]</li>
        <li>Pagamentos e assinaturas: 5 anos após a exclusão da conta, sem dados de contato, por obrigação fiscal. Depois são apagados automaticamente.</li>
        <li>Contatos que você enviou a anunciantes: ao excluir a conta, seu nome, celular e mensagem são substituídos por um aviso de remoção.</li>
      </ul>
      <p>[REVISAR: prazos de guarda de documentos de verificação após a análise]</p>

      <h2>6. Seus direitos</h2>
      <p>Você pode, a qualquer momento (art. 18 da LGPD):</p>
      <ul>
        <li>confirmar se tratamos seus dados e acessá-los;</li>
        <li>baixar uma cópia dos seus dados em formato aberto (JSON) em <Link href="/conta/privacidade" className="underline">Conta › Privacidade e dados</Link>;</li>
        <li>corrigir dados incompletos ou errados, na própria conta;</li>
        <li>excluir a conta e os dados, na mesma página, sem precisar falar com ninguém;</li>
        <li>revogar consentimentos (os que você deu ficam listados na mesma página) e saber com quem compartilhamos;</li>
        <li>pedir revisão de decisões automatizadas e se opor a tratamentos baseados em legítimo interesse;</li>
        <li>reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</li>
      </ul>
      <p>Para os demais pedidos, escreva para <a href={`mailto:${LEGAL.dpoEmail}`} className="underline">{LEGAL.dpoEmail}</a>. Respondemos em até 15 dias.</p>

      <h2>7. Decisões automatizadas</h2>
      <p>
        A ordem dos anúncios segue regras públicas (<Link href="/como-ordenamos" className="underline">Como ordenamos os anúncios</Link>).
        A detecção de anúncios duplicados aponta suspeitas, que são decididas por uma pessoa da equipe.
      </p>

      <h2>8. Cookies e armazenamento no navegador</h2>
      <p>
        Usamos só o necessário para o site funcionar: cookies da sessão de login e um identificador aleatório guardado no navegador para
        contar visualizações sem repetir. Não usamos cookies de publicidade nem de rastreamento de terceiros, por isso não pedimos aceite de cookies.
      </p>

      <h2>9. Segurança</h2>
      <p>
        Conexão cifrada (HTTPS), controle de acesso por linha no banco, documentos em armazenamento privado, CPF e IP guardados só como
        códigos irreversíveis, limite de tentativas no login e no envio de códigos. Em caso de incidente que possa causar risco relevante,
        avisaremos você e a ANPD.
      </p>

      <h2>10. Crianças e adolescentes</h2>
      <p>O site não é destinado a menores de 18 anos.</p>

      <h2>11. Mudanças</h2>
      <p>Quando esta política mudar de forma relevante, avisaremos antes de a mudança valer. A versão e a data ficam no topo da página.</p>
    </LegalDoc>
  );
}
