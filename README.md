# Quadra: portal de imóveis por assinatura

MVP de um portal de imóveis no modelo de assinatura: corretores, imobiliárias e proprietários pagam um valor fixo para anunciar, compradores navegam de graça e investidores assinam alertas de oportunidades.

- Especificação: [`PROMPT_SITE.md`](./PROMPT_SITE.md)
- Plano, esquema do banco e decisões: [`docs/FASE_0_PLANO.md`](./docs/FASE_0_PLANO.md)
- Para trocar o nome do site: `src/config/site.ts` (`SITE.name`)

## O que já funciona

**Fase 1, visitante:** home, busca com mapa e faixas pagas identificadas, página do imóvel, vitrine exclusiva do corretor (`/c/[slug]`), cadastro, login e favoritos.

**Fase 2, anunciante:**
- **Cadastro de corretor** com CRECI, celular confirmado por código, foto da carteira e selfie. A equipe confere o número na consulta pública do CRECI regional em `/admin/creci` antes de aprovar. Só depois disso o corretor ganha o selo e os anúncios entram no ar.
  - O COFECI não tem consulta automática pública. A interface `CreciVerifier` (`src/lib/creci/verifier.ts`) permite ligar um serviço automático depois.
- **Cadastro de proprietário** com CPF validado (guardado só como hash), celular confirmado e declaração de propriedade. Os anúncios passam por revisão em `/admin/anuncios`.
- **Cadastro de imóvel em 7 etapas** com rascunho salvo:
  - tipo, localização no mapa (endereço exato privado), características, fotos (reduzidas no navegador, com detecção de repetidas), preço e texto;
  - a IA sugere o título e a descrição. Com `ANTHROPIC_API_KEY` ela usa o Claude; sem a chave, monta um texto a partir dos dados;
  - telefone, e-mail e links não são aceitos no texto.
- **Regras do plano no banco:**
  - limite de anúncios ativos;
  - destaques de 7 dias com cota semanal, compartilhada na imobiliária;
  - confirmação de disponibilidade a cada 30 dias, com lembrete por e-mail e pausa automática (`/api/cron/expirar-anuncios`, diário).
- **Contato com código:**
  - o interessado confirma o celular antes de o contato chegar;
  - o consentimento é gravado com o texto exato aceito;
  - contatos repetidos do mesmo telefone são agrupados, e o anunciante pode contestar um contato;
  - o telefone e o WhatsApp do anunciante só aparecem depois da confirmação;
  - na versão de teste o código aparece na tela, porque SMS/WhatsApp ainda não está ligado.
- **Painel:** visão geral, meus imóveis (publicar, destacar, confirmar, pausar, vendido/alugado), contatos e estatísticas por dia e por imóvel.

**Fase 3, assinaturas:**
- **Planos** em `src/config/plans.ts` (fonte da verdade; o deploy copia para a tabela `plans`) e página pública `/planos` com o contador real do Programa Fundador.
- **Checkout** pela página de cobrança do Asaas (cartão, Pix ou boleto). O site nunca recebe dados de cartão. Sem `ASAAS_API_KEY`, a versão de teste usa um **pagamento simulado** (`/assinar/simulado/...`) que passa pelo mesmo processamento do webhook.
- **Webhook** `POST /api/webhooks/asaas`: confere o header `asaas-access-token`, processa cada evento uma vez só e ativa, renova ou marca atraso (5 dias de tolerância).
- **Troca de plano:** plano maior vale ao pagar; plano menor fica agendado para o fim do período pago. **Cancelamento** mantém o plano até o fim do período.
- **Limite no rebaixamento:** ao vencer, os anúncios mais antigos acima do limite são pausados; o anunciante escolhe quais manter em `/painel/assinatura/limite`. Com um plano maior, eles voltam sozinhos.
- **Programa Fundador:** ao aprovar o CRECI, os 100 primeiros recebem o Destaque por 3 meses (trava no banco). Aviso por e-mail 7 dias antes do fim; depois, Grátis.
- **Imobiliária:** o plano cria a imobiliária; `/painel/equipe` convida corretores por e-mail (até 10 vagas), remove e liga o rodízio de contatos.
- **Proprietário** assina o plano de R$ 39 logo após o cadastro, com o mesmo CPF. **Investidor** assina em `/investidor/assinatura`.
- Job diário `/api/cron/assinaturas`: ativa trocas agendadas, encerra assinaturas vencidas e envia o aviso do Fundador.

**Busca com IA:**
- Na home (aba "Descrever com IA") e em "Refazer o pedido" na busca, a pessoa escreve o que procura em texto livre.
- `POST /busca/ia` traduz o texto em filtros (`src/lib/ai/search-intent.ts`) e redireciona para `/busca` com tudo na URL. A IA roda uma vez por pedido.
  - Com `ANTHROPIC_API_KEY`, usa o Claude Haiku (`ANTHROPIC_SEARCH_MODEL`, padrão `claude-haiku-5-5`) com saída estruturada. Cidades, bairros, tipos e comodidades são conferidos contra o banco: a IA não consegue inventar filtro.
  - Sem a chave, se a IA falhar ou acima de 30 pedidos por hora do mesmo IP, usa o leitor de palavras-chave (`src/lib/search/intent.ts`).
- A tela mostra "Você pediu" e "Entendemos assim", com cada filtro removível.
  - **Comodidades exigidas** (`comodidades=`) filtram.
  - **Preferências** (`prefs=`), como "metrô" ou "silencioso", só ordenam. Nenhum imóvel some por causa delas, e cada cartão diz o que menciona e o que não menciona.
  - O que um anúncio não permite conferir aparece como aviso.
- As faixas pagas continuam identificadas e o plano do anunciante continua fora da relevância.

**Fase 4, investidor e alertas:**
- **Selo de preço** nos cartões e na página do imóvel: "Abaixo da média", "Na média" ou "Acima da média".
  - Compara o preço por m² com a mediana dos imóveis ativos parecidos (mesmo bairro, tipo, finalidade e faixa de quartos), **sem contar o próprio anúncio**.
  - Abaixo de 0,85 da mediana = abaixo; acima de 1,15 = acima. Com menos de 5 comparáveis, não há selo e a página explica o motivo. Limites em `RULES.priceBadge`.
  - O banco recalcula o grupo sozinho quando um preço muda ou um anúncio sai do ar (tabela `listing_price_evals`), e o job diário refaz tudo. A explicação pública está em `/como-ordenamos#selo-de-preco`.
- **Área do investidor** (`/investidor`), só com plano Radar, Investidor ou Profissional (a trava está no banco):
  - **Oportunidades:** imóveis abaixo da média por cidade, finalidade, tipo e desconto mínimo, do maior desconto para o menor. O Profissional exporta CSV.
  - **Análise do imóvel:** mediana, faixa p25 a p75, faixa de preço estimada, tabela de comparáveis e um texto explicativo da IA (Investidor e Profissional; até 20 por dia, guardado por 24 horas). Sem `ANTHROPIC_API_KEY`, o texto é montado a partir dos números. O Profissional imprime o relatório ou salva em PDF.
  - **Alertas por e-mail:** cidade, finalidade, tipos, faixa de preço e desconto mínimo. Radar: 1 cidade e envio diário; Investidor: 5 cidades e envio imediato; Profissional: sem limite.
- **Buscas salvas** (comprador): botão "Salvar busca" na busca, até 10 por pessoa, gerenciadas em `/conta/alertas`. Imóveis novos chegam num e-mail diário.
- Cada imóvel é avisado uma vez por alerta (tabela `alert_deliveries`). Só entram imóveis publicados depois que o alerta foi criado.
- Job `/api/cron/alertas`: diário pela Vercel (recalcula os selos e envia alertas diários e buscas salvas) e, com `?frequencia=imediata`, a cada 5 minutos pelo Supabase (veja abaixo).

**Contato do corretor no site:**
- Na página do imóvel e na vitrine, o botão **"Ver telefone"** mostra o celular confirmado do corretor, o botão de WhatsApp com mensagem pronta (com o código do imóvel), o e-mail profissional, o telefone do escritório e o endereço.
- O corretor preenche em **Meu cadastro → Contato público** (`/painel/cadastro#contato`). O celular é sempre o confirmado por código; para trocar, confirma o número novo.
- Cada abertura conta como "telefone visto" nas estatísticas do anúncio (uma por pessoa e anúncio por dia). Limite de 30 aberturas por hora por IP, contra coleta automática de telefones.
- Proprietários continuam com o contato pelo formulário com celular confirmado. Nos corretores de exemplo, o botão avisa que não há contato real.

**Visitas seguras e nota do corretor:**
- **Agendar visita** na página do imóvel (`/visitas/agendar/[id]`): a pessoa escolhe dia e horário (7h às 20h, de 2 horas a 60 dias à frente) e o anunciante confirma ou recusa em `/painel/visitas`.
- **Aprovação do proprietário** (imóveis anunciados por corretor):
  - O corretor aceita o pedido e a visita fica "Aguardando o proprietário". Para aceitar, o anúncio precisa ter o nome e o celular ou o e-mail do proprietário: na etapa "Local" do anúncio ou direto no pedido. Esses dados ficam com o endereço exato e não aparecem no anúncio.
  - O proprietário recebe um link (`/visita/proprietario/[código]`) por e-mail e, pelo botão "Enviar ao proprietário pelo WhatsApp", com a mensagem pronta. Ele aprova ou recusa sem criar conta e vê o horário, o primeiro nome do visitante, o selo de identidade e o corretor.
  - O link vale 7 dias ou até o horário da visita. "Reenviar link" gera um link novo e o anterior para de funcionar. O banco guarda só o hash do código.
  - Só depois da aprovação a visita fica "Confirmada" e o visitante vê o endereço. Corretor e visitante recebem e-mail com a resposta.
  - Imóvel anunciado pelo próprio dono: a confirmação dele já basta.
- **Identidade confirmada antes da primeira visita** (`/conta/verificacao`): celular confirmado, nome completo, CPF, data de nascimento, foto do documento e selfie com o documento.
  - O CPF fica guardado só como hash. Um CPF serve para uma conta.
  - O anunciante vê o nome, a selfie e o selo "Identidade confirmada", nunca o CPF.
  - Na versão de teste a conferência é simulada e aprova na hora. Em produção, sem um serviço de biometria contratado, vai para a fila da equipe em `/admin/visitantes`.
- **Antecedentes criminais, se o anunciante exigir** (opção em `/painel/visitas`):
  - O visitante confirma o CPF, informa o nome da mãe e autoriza. O portal consulta um provedor e guarda só o resultado, válido por 90 dias. O anunciante vê apenas "Antecedentes conferidos".
  - Se aparecer algum registro, a equipe analisa (homônimo, processo sem condenação ou condenação antiga não bloqueiam) e o detalhe é apagado depois da decisão.
  - Na versão de teste a consulta é simulada: CPFs que começam com `000` simulam um registro encontrado. Em produção a opção só aparece depois de ligar um provedor (`BACKGROUND_CHECKER`).
- **Segurança no dia:** o endereço exato só aparece para o visitante depois da confirmação; o anunciante pode avisar um contato de segurança pelo WhatsApp, marcar "realizada" ou "não compareceu" e denunciar o visitante. A equipe pode bloquear, e as visitas futuras dessa pessoa são canceladas.
- **Nota do corretor (1 a 5):**
  - Só avalia quem agendou visita pelo portal: depois do horário confirmado, ou se o pedido ficou 48 horas sem resposta. "Não compareceu" não conta. Uma avaliação por pessoa e por corretor, que pode ser editada.
  - A média aparece no cartão do imóvel, na página do imóvel e na vitrine a partir de 3 avaliações. As avaliações e as respostas ficam na vitrine (`/c/[slug]#avaliacoes`).
  - O corretor responde em `/painel/avaliacoes` e pode denunciar. A equipe decide em `/admin/avaliacoes`; a avaliação continua no ar até a decisão.
  - A nota não muda a ordem da busca. O seed não cria avaliações: nota só existe a partir de visitas reais.

## Publicar na internet (Vercel + Supabase)

Para o lançamento de verdade (domínio, e-mail, Asaas de produção, textos legais), siga [`docs/DEPLOY.md`](./docs/DEPLOY.md). O resumo abaixo coloca a versão de teste no ar.

1. Crie o projeto na Vercel importando este repositório.
2. Em **Storage**, adicione o **Supabase** na região São Paulo e conecte ao projeto. A integração preenche as variáveis do banco.
3. Em **Settings → Environment Variables**, adicione:
   - `SEED_SAMPLE_DATA=1`, para criar os dados de exemplo no primeiro deploy;
   - `CRON_SECRET`, um texto aleatório longo;
   - `ADMIN_EMAILS`, os e-mails que recebem os avisos de CRECI para verificar;
   - opcionalmente `ANTHROPIC_API_KEY`, para a busca, a sugestão de texto e a análise de preço com IA.
4. Clique em **Deploy**. O build roda `scripts/db-deploy.ts`, que aplica as migrações pendentes e, se pedido, cria os dados de exemplo.
5. No Supabase, em **Authentication → URL Configuration**, coloque o endereço da Vercel como Site URL.

A faixa "Versão de teste" e o bloqueio do Google ficam ligados até `NEXT_PUBLIC_SITE_MODE=production`.

**Cadastro e e-mail:** na versão de teste a conta é confirmada na hora, sem e-mail, porque o envio padrão do Supabase só entrega para a equipe do projeto. Antes de lançar, configure um e-mail próprio no Supabase (**Authentication → Emails → SMTP**, por exemplo com o Resend); em modo produção a confirmação por e-mail volta a valer. `AUTH_AUTO_CONFIRM=1` ou `0` força um dos comportamentos.

### Ligar o Asaas (sandbox)

1. Em sandbox.asaas.com, vá em **Integrações → Chave de API** e gere a chave.
2. Na Vercel, adicione `ASAAS_API_KEY` (a chave), `ASAAS_API_URL=https://sandbox.asaas.com/api/v3` e `ASAAS_WEBHOOK_TOKEN` (um texto aleatório de 32 a 255 caracteres, sem espaços). Faça um novo deploy.
3. No Asaas, em **Integrações → Webhooks**, crie um webhook com a URL `https://SEU-SITE/api/webhooks/asaas`, o mesmo token em "Token de autenticação", envio sequencial e os eventos de cobrança (`PAYMENT_*`) e de assinatura (`SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED`).
4. Teste assinando um plano e pagando na página do Asaas com os dados de teste do sandbox.

Para produção, troque a chave e a URL (`https://api.asaas.com/v3`) e defina `NEXT_PUBLIC_SITE_MODE=production` (isso também desliga o pagamento simulado).

### Alertas imediatos (a cada 5 minutos)

A Vercel só agenda jobs diários no plano gratuito, então o aviso imediato dos planos Investidor e Profissional é chamado pelo próprio Supabase. Sem isso, esses alertas saem no job diário.

1. No Supabase, em **Database → Extensions**, ligue `pg_cron` e `pg_net`.
2. No **SQL Editor**, rode o bloco abaixo trocando o endereço do site e colocando o mesmo valor do `CRON_SECRET` da Vercel. O segredo fica guardado no Vault do Supabase, não no código:

```sql
select vault.create_secret('https://SEU-SITE.vercel.app', 'quadra_site_url');
select vault.create_secret('COLE-AQUI-O-CRON_SECRET', 'quadra_cron_secret');

select cron.schedule('quadra-alertas-imediatos', '*/5 * * * *', $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'quadra_site_url')
           || '/api/cron/alertas?frequencia=imediata',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'quadra_cron_secret')
    )
  );
$$);
```

Para conferir: `select * from cron.job_run_details order by start_time desc limit 5;`. Para desligar: `select cron.unschedule('quadra-alertas-imediatos');`.

## Rodar no seu computador

Pré-requisitos: Node.js 22+, Docker Desktop aberto.

```bash
npm install
npm run setup:local   # sobe o Supabase local, cria as tabelas e os 200 imóveis de exemplo
cp .env.example .env.local   # depois preencha com as chaves que o comando acima mostrou
npm run dev
```

Abra http://localhost:3000.

O `npm run setup:local` mostra no final a `PUBLISHABLE_KEY` e a `SECRET_KEY` do Supabase local. Copie-as para o `.env.local` junto com:

```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
```

### Logins de exemplo (senha `exemplo123`)

| E-mail | Perfil |
| --- | --- |
| `comprador@exemplo.invalid` | Comprador (identidade de visitante já confirmada) |
| `ana@exemplo.invalid` | Corretora (plano Topo) |
| `karina@exemplo.invalid` | Imobiliária |
| `paulo@exemplo.invalid` | Proprietário |
| `investidor@exemplo.invalid` | Investidor (plano Investidor, com um alerta em São Paulo) |
| `admin@exemplo.invalid` | Administrador |

Painel do banco (Supabase Studio): http://127.0.0.1:54323 · E-mails de teste: http://127.0.0.1:54324

**Feed de vídeos e administração (Fase 5):**
- **Vídeo do anúncio:** na etapa "Fotos", o anunciante sobe um vídeo vertical (MP4 ou WEBM, até 60 segundos e 50 MB, um por anúncio). O navegador lê a duração e gera a capa; o banco recusa vídeo acima de 60 s.
- **Feed** (`/feed`, "Vídeos" no menu): tela cheia, um vídeo por vez, rolando para o próximo. Toca sem som até o toque, tem filtro por cidade, botões de salvar e contato e "Ver imóvel". Entram anúncios ativos com vídeo de planos que incluem o feed (Essencial, Destaque, Topo e Imobiliária), na ordem da prioridade do plano e, dentro dela, num rodízio que muda todo dia. Cada vídeo assistido conta nas estatísticas.
- **Denúncias:** "Denunciar anúncio" na página do imóvel, com login, uma denúncia aberta por pessoa e anúncio e até 10 por dia. Texto com telefone ou link é removido. A equipe decide em `/admin/denuncias`: pausar (com o motivo, que o anunciante recebe por e-mail) ou descartar.
- **Duplicados:** ao publicar ou trocar fotos, o banco procura o mesmo endereço normalizado com a mesma finalidade, os mesmos quartos e área parecida (até 10% ou 3 m²), e fotos quase iguais (dHash a até 6 bits). Só cria a suspeita: nada sai do ar sozinho. Em `/admin/duplicados` a equipe compara lado a lado e pausa um dos dois ou descarta.
- **Administração** (`/admin`):
  - Filas de trabalho com contagem.
  - Receita mensal recorrente (separando a das assinaturas de exemplo), assinaturas pagas, imóveis no ar e contatos dos últimos 30 dias, com gráfico por dia e tabela.
  - Corretores aprovados por plano, receita por plano e imóveis no ar por cidade.
  - `/admin/leads-contestados`: aceitar (o contato sai das estatísticas do anunciante) ou recusar, com observação por e-mail.
  - `/admin/usuarios`: busca por e-mail ou nome; suspender (bloqueia o login, tira os anúncios do ar e cancela visitas futuras) e reativar; plano cortesia de 1 a 12 meses, sem cobrança, para o tipo de conta certo.
  - `/admin/planos`: assinaturas e receita por plano, e tirar ou voltar um plano da venda (quem já assina continua). Preços e limites mudam por migração, para não alterar cobranças sem querer.
- Os vídeos de exemplo (`scripts/sample-videos/`) foram gerados por código com `npx tsx scripts/make-sample-videos.ts`, que precisa do ffmpeg instalado. O seed só os envia ao Storage, então o deploy não precisa de ffmpeg.

**Produção (Fase 6):**
- **Segurança:**
  - Política de conteúdo (CSP) com nonce novo a cada página e cabeçalhos de proteção (sem embutir o site em outro, HSTS, sem "X-Powered-By").
  - Limite de tentativas no login (por conexão e por e-mail), no cadastro, no "Esqueci minha senha", nos códigos de celular e no formulário de contato.
  - Conteúdo real dos arquivos enviados conferido pelos primeiros bytes: arquivo que não é foto, vídeo ou PDF de verdade é apagado.
  - Funções do banco que exigem login fechadas para visitantes.
  - Teste automático (`tests/db/seguranca.test.ts`) que falha se uma tabela nova ficar sem RLS ou se algo novo for liberado ao visitante sem querer.
  - Em modo produção, o código de celular simulado é desligado (o envio real é pelo WhatsApp: veja `docs/WHATSAPP.md`).
- **Senha:** "Esqueci minha senha" em `/entrar` manda um link por e-mail que leva a `/conta/senha`; "Trocar senha" na conta.
- **LGPD** (`/conta/privacidade`):
  - Baixar todos os seus dados em JSON e ver os consentimentos registrados, com a versão do texto aceito.
  - Excluir a conta com a senha e a palavra EXCLUIR. Fotos, documentos e o resto saem; os contatos enviados ficam sem nome, telefone e mensagem; pagamentos ficam 5 anos sem dados de contato e depois são apagados pelo job diário.
  - A equipe também exclui a pedido em `/admin/usuarios`.
- **SEO:**
  - Páginas de cidade e bairro (`/venda/sao-paulo`, `/aluguel/sao-paulo/pinheiros`) com números reais do banco: quantidade, preço mediano e m² mediano.
  - Dados estruturados (schema.org) nas páginas de imóvel e de lugar.
  - `sitemap.xml` refeito a cada hora e `robots.txt`; na versão de teste nada é indexado.
- **Páginas:** `/para-corretores`, `/para-investidores` (com a contagem real de anúncios abaixo da média), `/termos` e `/privacidade` em rascunho para revisão de advogado (dados da empresa em `src/config/legal.ts`), página 404 e página de erro.
- **Imagens:** só WEBP, poucos tamanhos e 31 dias de cache, para gastar menos com conversão de imagem na Vercel; os primeiros cartões carregam sem esperar a rolagem.
- **Publicação:** passo a passo completo em [`docs/DEPLOY.md`](./docs/DEPLOY.md).

**WhatsApp oficial (Passo 2):**
- **Código pelo WhatsApp:** com `OTP_PROVIDER=whatsapp`, o código de confirmação do celular vai pelo modelo de autenticação da Meta, com botão "Copiar código". A tela acompanha a entrega e avisa quando o número não tem WhatsApp.
- **Avisos ao anunciante:** contato novo, pedido de visita e anúncio perto de sair do ar também chegam no WhatsApp, para quem liga os avisos em Painel → Meu cadastro. A autorização fica registrada com o texto aceito e o número; responder **SAIR** desliga na hora.
- **Webhook** `/api/webhooks/whatsapp`: confere a assinatura da Meta, atualiza a entrega de cada código e aviso e trata o SAIR.
- Na versão de teste, sem configuração, as mensagens são simuladas (aparecem no registro do servidor). Configuração passo a passo em [`docs/WHATSAPP.md`](./docs/WHATSAPP.md).

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Site em modo desenvolvimento |
| `npm test` | Testes de lógica (Vitest) |
| `npm run test:db` | Testes de segurança e regras do banco (RLS, limites do plano, destaques, expiração); precisa do Supabase local com o seed |
| `npm run e2e` | Testes de fluxo no navegador (Playwright), desktop e celular |
| `npm run typecheck` / `npm run lint` | Tipos e lint |
| `npm run seed` | Recria os dados de exemplo |
| `npm run seed:clear` | Apaga todos os dados de exemplo |
| `npm run db:reset` | Recria o banco local a partir das migrações |

## Estrutura

```
supabase/migrations/   tabelas, RLS, busca e dados de referência (SQL)
scripts/               seed e geradores de fotos e vídeos ilustrativos
src/config/            nome do site, regras de negócio
src/lib/domain/        regras puras (faixas, CPF, telefone, CRECI, preço, dHash), testadas com Vitest
src/lib/data/          consultas ao banco (servidor)
src/lib/ai/            sugestão de título e descrição (Claude ou texto montado)
src/lib/otp/           código de verificação por telefone (simulado por enquanto)
src/lib/creci/         verificação do CRECI (manual; interface para automática)
src/app/(site)/        páginas do portal
src/app/(site)/painel/ painel do anunciante (cadastro, imóveis, contatos, estatísticas)
src/app/(site)/admin/  métricas, filas de conferência, denúncias, duplicados, usuários e planos
src/app/feed/          feed de vídeos em tela cheia
src/app/c/[slug]/      vitrine exclusiva do corretor (sem concorrentes)
tests/                 unit (Vitest), db (RLS) e e2e (Playwright)
```

## Dados de exemplo

Todos os dados criados pelo seed são fictícios e marcados: `is_sample = true`, títulos com `[EXEMPLO]`, e-mails `@exemplo.invalid` e fotos ilustrativas geradas por código com a marca "IMAGEM ILUSTRATIVA · EXEMPLO". O seed se recusa a rodar contra um projeto remoto do Supabase, a não ser que `SEED_ALLOW_REMOTE=1` (usado só no deploy da versão de teste).
