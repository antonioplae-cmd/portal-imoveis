# Prompt para o Claude Code: portal de imóveis por assinatura (Passo 1, o site)

> Como usar: crie uma pasta vazia no computador, coloque este arquivo nela, abra o Claude Code nessa pasta e diga:
> "Leia o PROMPT_SITE.md e execute a Fase 0. Me mostre o plano antes de começar a Fase 1."

---

## Contexto

Você vai construir o MVP de um portal de imóveis brasileiro no modelo da Rightmove (Reino Unido): corretores e imobiliárias pagam uma **assinatura mensal** para anunciar, com níveis de destaque, e compradores navegam de graça. Existe também uma **assinatura para investidores**, que recebem alertas de imóveis abaixo do preço da região.

Nome provisório: **[NOME DA PLATAFORMA]**. Deixe o nome numa única constante de configuração para trocar depois.

O líder do mercado é o Grupo OLX (ZAP Imóveis, VivaReal e OLX). O produto precisa resolver, de forma visível, os problemas que os corretores e os compradores têm com esses portais:

| Problema nos portais atuais | Como o nosso site resolve |
| --- | --- |
| A página do anúncio mostra imóveis de outros corretores, mesmo quando o próprio corretor mandou o link para o cliente | **Link de vitrine exclusiva**: cada imóvel e cada corretor têm uma URL compartilhável sem nenhum concorrente na página |
| Leads falsos, duplicados ou de outros corretores | **Lead verificado**: o comprador confirma o telefone por código antes do contato chegar; duplicados são agrupados; contatos de corretores são marcados; o corretor pode contestar um lead ruim |
| Preço alto e confuso, cobrança por lead | **Preço fixo e transparente**, sem cobrança por lead, com plano gratuito de entrada |
| Anúncios duplicados, desatualizados ou falsos | **Detecção de duplicados** (endereço e fotos), **selo de corretor verificado** (CRECI conferido pela moderação) e **expiração automática**: o anúncio sai do ar se o corretor não confirmar que ainda está disponível a cada 30 dias |
| O comprador não sabe se o preço é bom | **Selo de preço** comparando o preço por m² com imóveis parecidos do bairro na própria base ("abaixo da média", "na média", "acima da média"), sempre mostrando a base do cálculo |
| Descrições ruins e fotos mal tratadas | **IA no cadastro**: gera título e descrição a partir dos dados e fotos e sugere melhorias |

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- Supabase: Postgres (com PostGIS para busca por mapa), Auth, Storage para fotos e vídeos, Row Level Security em todas as tabelas
- Mapa: Leaflet + OpenStreetMap
- IA: API da Anthropic (modelo `claude-sonnet-5-5`), chamada só no servidor, com a chave em variável de ambiente
- Pagamentos recorrentes: crie uma interface `PaymentProvider` e implemente primeiro o **Asaas** em modo sandbox (cartão, Pix e boleto). O código não pode depender diretamente de um provedor
- Envio do código de verificação de telefone: interface `OtpProvider` com um mock no desenvolvimento; o provedor real fica para o Passo 2 (WhatsApp oficial)
- Deploy: Vercel
- Testes: Vitest para a lógica (planos, limites, selo de preço, deduplicação) e Playwright para os fluxos principais

## Tipos de usuário

1. **Visitante/comprador** (grátis): busca, mapa, feed de vídeos, favoritos, alertas simples de busca, contato com o corretor.
2. **Corretor** (assinatura): perfil com CRECI, cadastro de imóveis, painel de leads e estatísticas.
3. **Imobiliária** (assinatura de equipe): vários corretores sob uma conta, distribuição de leads.
4. **Investidor** (assinatura): alertas de oportunidades e análise de preço.
5. **Admin**: moderação de anúncios, verificação de CRECI, gestão de planos e denúncias.

## Planos (valores em configuração, fáceis de mudar)

**Corretores**

| Plano | Preço/mês | Anúncios ativos | Publicações em destaque por semana | Posição na busca | Vídeos no feed |
| --- | --- | --- | --- | --- | --- |
| Grátis | R$ 0 | 5 | 0 | Padrão | Não |
| Essencial | R$ 99 | 30 | 2 | Padrão | Sim |
| Destaque | R$ 249 | 100 | 10 | Acima do padrão, selo "Destaque" | Sim, com prioridade |
| Topo | R$ 499 | Ilimitado | 30 | Faixa "Topo" no alto da busca e da home da cidade | Sim, prioridade máxima |
| Imobiliária | R$ 990 | Ilimitado, até 10 corretores | 50 | Igual ao Topo | Sim |

**Investidores**

| Plano | Preço/mês | O que inclui |
| --- | --- | --- |
| Radar | R$ 49 | Alertas diários de imóveis abaixo da média em 1 cidade |
| Investidor | R$ 149 | Até 5 cidades, alertas imediatos, análise de preço detalhada por IA |
| Profissional | R$ 399 | Cidades ilimitadas, relatório por imóvel, exportação de dados |

**Programa Fundador**: os 100 primeiros corretores verificados ganham o plano Destaque grátis por 3 meses. Mostre um contador de vagas restantes que seja real (calculado do banco), nunca inventado.

A posição na busca precisa ser justa e explicada: os anúncios pagos aparecem em faixas identificadas ("Topo", "Destaque"), e dentro de cada faixa a ordem segue a relevância para a busca do usuário. Nunca esconda anúncios de planos menores.

## Páginas

**Públicas**
- Home: busca por cidade/bairro, imóveis em destaque da cidade, chamada para corretores ("Anuncie sem pagar por lead")
- Busca: filtros (venda/aluguel, tipo, preço, quartos, vagas, área, bairro), lista + mapa lado a lado no desktop e alternáveis no celular, ordenação, salvar busca como alerta
- Feed: vídeos verticais em tela cheia dos imóveis, com rolagem estilo Reels, botão de contato e de favorito
- Página do imóvel: galeria, vídeo, dados, mapa aproximado (sem o número exato, se o corretor quiser), selo de preço com explicação, imóveis do mesmo corretor, botão de contato com verificação de telefone
- Vitrine do corretor: `/c/[slug]` com só os imóveis dele; `/c/[slug]/[imovel]` com o imóvel sem nada de concorrentes
- Planos e preços, Para corretores, Para investidores, Termos de uso, Política de privacidade (LGPD)

**Corretor (logado)**
- Onboarding: dados, CRECI, foto, cidade de atuação; o CRECI vai para a fila de verificação do admin
- Cadastro de imóvel em etapas: dados → fotos/vídeo → a IA sugere título e descrição (editável) → revisão → publicar. Verificar limites do plano antes de publicar
- Meus imóveis: status, botão "ainda disponível" (renova os 30 dias), destacar (consome cota semanal), pausar, marcar como vendido
- Leads: caixa de entrada com nome, telefone verificado, imóvel, mensagem, status (novo, em contato, visita marcada, perdido, fechado), botão "contestar lead"
- Estatísticas: visualizações, cliques no contato e leads por imóvel e por semana
- Assinatura: plano atual, trocar de plano, histórico de pagamentos

**Investidor (logado)**
- Oportunidades: lista de imóveis com selo "abaixo da média", filtrável por cidade, desconto mínimo e tipo
- Meus alertas: criar e editar alertas (cidade, faixa de preço, desconto mínimo, tipo)
- Análise do imóvel: preço por m² comparado com os semelhantes do bairro, quantos comparáveis foram usados, faixa de preço estimada e o aviso de que não é recomendação de investimento

**Admin**
- Fila de verificação de CRECI, fila de moderação de anúncios e denúncias, suspeitas de duplicidade, gestão de usuários e planos, métricas gerais (corretores ativos por plano, receita mensal recorrente, leads por dia, imóveis ativos por cidade)

## Regras de negócio importantes

- **Selo de preço**: calcular o preço por m² mediano de imóveis ativos do mesmo tipo, bairro e faixa de quartos. Com menos de 5 comparáveis, não mostrar o selo. Abaixo de 85% da mediana: "abaixo da média"; entre 85% e 115%: "na média"; acima: "acima da média". Mostrar sempre o número de comparáveis
- **Duplicados**: comparar endereço normalizado + área + quartos, e hash perceptual das fotos. Suspeitas vão para o admin; nada é apagado automaticamente
- **Expiração**: anúncio sem confirmação em 30 dias vai para "pausado" e o corretor recebe um aviso (por e-mail agora; WhatsApp no Passo 2)
- **Lead verificado**: o comprador informa nome e telefone, recebe um código, e só depois o lead é criado. Guarde o consentimento para contato (texto aceito, data e hora). Isso prepara o Passo 2, porque o WhatsApp só pode ser usado com consentimento
- **Alertas do investidor e do comprador**: um job agendado diário (e imediato no plano Investidor) cruza imóveis novos com os alertas e envia por e-mail
- **LGPD**: consentimentos registrados, opção de apagar a conta e os dados, telefone do corretor só aparece depois da verificação do comprador

## Modelo de dados (ponto de partida, ajuste se precisar)

`profiles` (id, tipo, nome, telefone, cidade), `brokers` (profile_id, creci, creci_status, slug, bio, agency_id), `agencies`, `plans`, `subscriptions` (usuário, plano, status, provedor, datas), `listings` (corretor, tipo, finalidade, preço, área, quartos, banheiros, vagas, endereço, bairro, cidade, geom PostGIS, status, tier de destaque, confirmado_em, expira_em), `listing_media` (fotos e vídeos, ordem, hash), `price_stats` (cache por bairro/tipo/quartos), `leads` (imóvel, corretor, comprador, telefone verificado, mensagem, status, contestado), `consents`, `favorites`, `saved_searches`, `investor_alerts`, `boosts` (destaques usados por semana), `reports` (denúncias), `duplicate_flags`, `events` (visualizações e cliques, para estatísticas).

## Design

- Visual limpo, moderno e confiável, pensado primeiro para o celular (a maioria do público vai acessar pelo telefone)
- Fotos grandes, tipografia clara, cores sóbrias com uma cor de destaque
- Nada de depoimentos, avaliações ou números de usuários inventados. Onde precisar de prova social, use números reais do banco ou deixe um espaço para preencher depois
- Acessibilidade: contraste adequado, navegação por teclado, textos alternativos nas fotos

## Fases de execução

Trabalhe por fases. Ao fim de cada fase, rode os testes, me mostre o que foi feito, como testar e o que vem a seguir, e espere meu ok antes da próxima.

- **Fase 0, plano**: confirme a stack, liste as variáveis de ambiente necessárias, desenhe o esquema do banco e o mapa de páginas. Me diga o que eu preciso criar (conta no Supabase, Vercel, Asaas sandbox, chave da Anthropic) e como.
- **Fase 1, base**: projeto, autenticação, esquema do banco com RLS, layout, home, busca com filtros e mapa, página do imóvel, vitrine do corretor. Crie um script de dados de exemplo (seed) com uns 200 imóveis fictícios claramente marcados como exemplo, em 2 cidades, só para desenvolvimento.
- **Fase 2, corretor**: onboarding com CRECI, cadastro de imóvel com IA, limites por plano, destaques, expiração, painel de leads com verificação de telefone (mock) e estatísticas.
- **Fase 3, assinaturas**: planos, checkout pelo Asaas sandbox, webhooks de pagamento, troca e cancelamento de plano, Programa Fundador.
- **Fase 4, investidor**: selo de preço, página de oportunidades, alertas e o job de envio.
- **Fase 5, feed e admin**: feed de vídeos verticais, painel de admin, moderação, duplicados e denúncias.
- **Fase 6, produção**: revisão de segurança (RLS, rate limit no envio de código e no formulário de contato, validação de upload), SEO (páginas de cidade e bairro geradas, sitemap, metadados), performance das imagens, termos e privacidade em rascunho para revisão de advogado, e o passo a passo de deploy na Vercel.

Comece pela Fase 0.
