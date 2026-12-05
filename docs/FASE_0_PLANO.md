# Fase 0: plano do portal de imóveis por assinatura

> Documento de planejamento. Nada de código foi escrito ainda. As decisões da seção 10 foram respondidas; a Fase 1 está em andamento.

---

## 1. Stack confirmada

| Camada | Escolha | Observações |
| --- | --- | --- |
| Front e back | Next.js 15 (App Router) + TypeScript + Tailwind CSS 4 | Server Components para as páginas públicas (bom para SEO); Server Actions e Route Handlers para mutações e webhooks |
| Banco, auth e arquivos | Supabase: Postgres + PostGIS, Auth, Storage, RLS em todas as tabelas | Migrações versionadas com a Supabase CLI (`supabase/migrations`) |
| Mapa | Leaflet + react-leaflet + OpenStreetMap | O servidor público de tiles do OSM **não pode** ser usado para tráfego comercial pesado. A URL dos tiles fica numa variável de ambiente para trocar por um provedor (MapTiler, Stadia, Carto) antes do lançamento |
| Endereço | ViaCEP (preenche rua/bairro/cidade pelo CEP) + Nominatim para geocodificar, com cache e o corretor ajustando o pino no mapa | Nominatim tem limite de 1 requisição/s; atrás de uma interface `Geocoder` para trocar depois |
| IA | SDK oficial `@anthropic-ai/sdk`, modelo `claude-sonnet-5-5`, só no servidor | Saída estruturada (JSON validado) para título/descrição; esforço `low`/`medium` para textos de anúncio (mais barato e rápido); fallback automático do servidor em caso de recusa |
| Pagamentos | Interface `PaymentProvider` + implementação **Asaas** (sandbox): cartão, Pix e boleto | O cliente paga na página de cobrança do próprio Asaas: **nunca** recebemos dados de cartão (menos risco e sem exigência de PCI) |
| Código de telefone | Interface `OtpProvider` + `MockOtpProvider` | O mock grava o código no log do servidor e o mostra numa faixa visível só em desenvolvimento. WhatsApp oficial no Passo 2 |
| E-mail (novo) | Interface `EmailProvider` + `ConsoleEmailProvider` (dev) + **Resend** (produção) | O prompt pede e-mails de alerta e de expiração, mas não define o serviço. Resend tem plano grátis e integra bem com Next.js |
| Jobs agendados | Supabase `pg_cron` + `pg_net` chamando rotas protegidas do Next.js (`/api/cron/*` com `CRON_SECRET`) | O cron da Vercel no plano Hobby só roda 1x por dia; o `pg_cron` permite o alerta "imediato" do plano Investidor (a cada 5 min) sem depender do plano da Vercel |
| Rate limit | Tabela no Postgres + função SQL (janela deslizante) | Sem serviço extra no MVP; dá para trocar por Upstash Redis se o volume crescer |
| Hash de fotos | `sharp` + dHash (64 bits) calculado no upload | Distância de Hamming ≤ 6 = foto suspeita de duplicada |
| Validação | Zod (formulários, Server Actions, webhooks, saída da IA) | |
| Testes | Vitest (lógica) + Playwright (fluxos) | |
| Deploy | Vercel | **Atenção:** o plano Hobby da Vercel é só para uso não comercial. Para lançar o portal (que cobra assinatura) será preciso o plano Pro (US$ 20/mês). Para desenvolver, o Hobby basta |

---

## 2. O que você precisa criar (e como)

Nenhuma conta precisa ser paga para as Fases 1 a 5.

1. **GitHub** (essencial nesta sessão): esta sessão roda num contêiner na nuvem que é apagado depois de um tempo sem uso. Crie um repositório **privado** vazio (ex.: `portal-imoveis`) em github.com → New repository, e me diga o nome (`usuario/repositorio`). Eu salvo o trabalho lá ao fim de cada fase.
2. **Supabase** (supabase.com → Start your project, login com o GitHub):
   - New project → nome `portal-imoveis-dev`, região **South America (São Paulo)**, guarde a senha do banco.
   - Em *Project Settings → API Keys*, copie: a **Project URL**, a **Publishable key** e a **Secret key** (em projetos antigos aparecem como `anon` e `service_role`).
   - Em *Project Settings → Database → Connection string*, copie a URI (modo *Session pooler*), com a senha.
   - Eu ativo PostGIS, `pg_cron` e `pg_net` pelas migrações; você não precisa clicar em nada.
3. **Anthropic** (console.anthropic.com): crie a conta, adicione créditos (US$ 5 bastam para o desenvolvimento) e gere uma chave em *API Keys*. Recomendo criar um *Workspace* separado para o projeto e colocar um limite de gasto mensal.
4. **Asaas sandbox** (sandbox.asaas.com): crie a conta de teste (não precisa de CNPJ real nem aprovação). Em *Integrações → Chave de API*, gere a chave (começa com `$aact_`). O webhook eu configuro na Fase 3, quando houver uma URL pública.
5. **Vercel** (vercel.com, login com o GitHub): só na Fase 6. Basta a conta; o projeto eu importo do repositório.
6. **Resend** (resend.com): só na Fase 4 (alertas por e-mail). Para enviar de verdade é preciso um domínio verificado; até lá os e-mails aparecem no log.

**Como me passar as chaves com segurança:** não cole chaves no chat. Na Fase 1 eu crio o arquivo `.env.example`; você cria o `.env.local` na sua máquina ou nas configurações do ambiente desta sessão (eu indico onde). Para rodar o projeto aqui, posso trabalhar com Supabase local (Docker) até as chaves reais chegarem.

---

## 3. Variáveis de ambiente

Arquivo completo em [`docs/env.example`](./env.example). Resumo:

| Variável | Onde é usada | Pública? |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Links absolutos, SEO, webhooks | sim |
| `NEXT_PUBLIC_SUPABASE_URL` | Cliente Supabase | sim |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Cliente Supabase (sujeito ao RLS) | sim |
| `SUPABASE_SECRET_KEY` | Só no servidor: webhooks, jobs, seed (ignora o RLS) | **não** |
| `DATABASE_URL` | Migrações e seed | **não** |
| `ANTHROPIC_API_KEY` | IA no servidor | **não** |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | não |
| `PAYMENT_PROVIDER` | `asaas` | não |
| `ASAAS_API_URL` | `https://sandbox.asaas.com/api/v3` (produção: `https://api.asaas.com/v3`) | não |
| `ASAAS_API_KEY` | Chamadas ao Asaas | **não** |
| `ASAAS_WEBHOOK_TOKEN` | Confere o header `asaas-access-token` dos webhooks | **não** |
| `OTP_PROVIDER` | `mock` (Passo 2: `whatsapp`) | não |
| `HASH_SECRET` | Hash de CPF, IP e códigos (opcional: sem ele, deriva da chave secreta do Supabase) | **não** |
| `EMAIL_PROVIDER` / `RESEND_API_KEY` / `EMAIL_FROM` | Envio de e-mails | chave **não** |
| `CRON_SECRET` | Protege `/api/cron/*` | **não** |
| `NEXT_PUBLIC_MAP_TILE_URL` / `NEXT_PUBLIC_MAP_ATTRIBUTION` | Tiles do mapa | sim |
| `GEOCODER_PROVIDER` | `nominatim` | não |
| `ADMIN_EMAILS` | E-mails que viram admin no primeiro login | **não** |

O nome da plataforma **não** é variável de ambiente: fica na constante `SITE.name` em `src/config/site.ts`, como pedido. Planos e preços ficam em `src/config/plans.ts` e são sincronizados para a tabela `plans` (o código é a fonte da verdade; o admin pode ajustar preços no banco).

---

## 4. Arquitetura do código

```
src/
  app/
    (public)/            home, busca, imovel, feed, planos, paginas institucionais
    c/[slug]/            vitrine exclusiva do corretor (layout sem nada de concorrentes)
    (auth)/              entrar, cadastrar, recuperar senha
    painel/              area do corretor e da imobiliaria
    investidor/          area do investidor
    admin/               area de moderacao
    api/
      webhooks/asaas/    webhooks de pagamento
      cron/              jobs chamados pelo pg_cron
      otp/               envio e conferencia de codigo
  config/                site.ts, plans.ts, rules.ts (limiares do selo, prazos)
  lib/
    domain/              regras puras e testaveis: planos, limites, ranking, selo de preco, dedup
    providers/
      payment/           PaymentProvider + asaas/
      otp/               OtpProvider + mock/
      email/             EmailProvider + console/ + resend/
      geocoder/          Geocoder + nominatim/
      ai/                listing-copy.ts, price-analysis.ts (Anthropic)
    supabase/            clientes server/browser/admin, tipos gerados
  components/
supabase/
  migrations/            SQL versionado (tabelas, RLS, funcoes, cron)
  seed/                  script de dados de exemplo
tests/
  unit/                  Vitest
  e2e/                   Playwright
```

Princípios:
- As **regras de negócio** ficam em `lib/domain` como funções puras (sem banco, sem rede), o que deixa os testes do Vitest simples e rápidos.
- Os **provedores externos** ficam atrás de interfaces e são escolhidos por variável de ambiente. Nenhum arquivo fora de `providers/payment/asaas` conhece o Asaas.
- Toda operação que precisa ignorar o RLS (webhook, job, seed) usa o cliente com a chave secreta e roda **só no servidor**.

---

## 5. Esquema do banco

Convenções: `id uuid` como chave primária, `created_at`/`updated_at` em todas as tabelas, valores em **centavos** (`bigint`), enums do Postgres para status.

### 5.1 Pessoas e contas

**`profiles`** (1:1 com `auth.users`)
`id` (= auth.users.id), `role` enum (`buyer`, `broker`, `agency_admin`, `investor`, `admin`), `full_name`, `phone`, `phone_verified_at`, `city_id`, `avatar_path`, `deleted_at` (LGPD).
Um usuário pode ser corretor **e** investidor: o papel principal fica em `role` e a assinatura de investidor é independente.

**`agencies`**: `id`, `name`, `slug`, `creci_juridico`, `owner_profile_id`, `logo_path`, `lead_distribution` enum (`listing_owner`, `round_robin`).

**`brokers`**: `profile_id` (PK), `creci`, `creci_uf`, `creci_status` enum (`pending`, `approved`, `rejected`), `creci_reviewed_by`, `creci_reviewed_at`, `creci_rejection_reason`, `slug` (único, usado em `/c/[slug]`), `bio`, `agency_id` (nulo se autônomo), `show_exact_address_default`, `is_founder`, `founder_granted_at`.

### 5.2 Planos e cobrança

**`plans`**: `id` (texto: `free`, `essencial`, `destaque`, `topo`, `imobiliaria`, `radar`, `investidor`, `profissional`), `audience` enum (`broker`, `investor`), `name`, `price_cents`, `max_active_listings` (nulo = ilimitado), `weekly_boosts`, `search_band` enum (`standard`, `destaque`, `topo`), `feed_videos` bool, `feed_priority` int, `max_seats`, `max_cities`, `alert_frequency` enum (`daily`, `immediate`), `features` jsonb, `active`.

**`subscriptions`**: `id`, `profile_id` **ou** `agency_id` (dono da assinatura), `plan_id`, `status` enum (`trialing`, `active`, `past_due`, `canceled`, `expired`), `provider` (`asaas`, `founder`, `manual`), `provider_customer_id`, `provider_subscription_id`, `billing_type` (`CREDIT_CARD`, `PIX`, `BOLETO`), `current_period_start`, `current_period_end`, `cancel_at_period_end`, `canceled_at`.
Índice único parcial: no máximo **uma assinatura ativa por dono e por público** (corretor/investidor).

**`payments`**: `id`, `subscription_id`, `provider_payment_id`, `amount_cents`, `status`, `billing_type`, `due_date`, `paid_at`, `invoice_url`. (Histórico de pagamentos do painel.)

**`webhook_events`**: `id`, `provider`, `provider_event_id` (único), `type`, `payload` jsonb, `processed_at`, `error`. Garante que o mesmo webhook processado duas vezes não cobre nem ative duas vezes (idempotência).

### 5.3 Imóveis

**`cities`**: `id`, `name`, `uf`, `slug`, `geom`. **`neighborhoods`**: `id`, `city_id`, `name`, `slug`, `geom` (opcional). Usadas no filtro, no selo de preço e nas páginas de SEO da Fase 6.

**`listings`**
- Dono: `broker_id`, `agency_id`
- Classificação: `purpose` enum (`sale`, `rent`), `property_type` enum (`apartment`, `house`, `condo_house`, `studio`, `land`, `commercial`, `farm`…)
- Valores: `price_cents`, `condo_fee_cents`, `iptu_cents`
- Características: `area_m2`, `bedrooms`, `bathrooms`, `parking_spots`, `suites`, `amenities` text[]
- Endereço: `cep`, `street`, `number`, `complement`, `neighborhood_id`, `city_id`, `address_normalized`, `geom geography(Point)`, `geom_public geography(Point)` (deslocado de 150 a 300 m quando `show_exact_address = false`), `show_exact_address`
- Texto: `title`, `description`, `ai_generated` bool
- Ciclo de vida: `status` enum (`draft`, `pending_review`, `active`, `paused`, `sold`, `rented`, `removed`), `published_at`, `confirmed_at`, `expires_at` (= confirmed_at + 30 dias), `paused_reason` (`expired`, `manual`, `plan_limit`, `moderation`)
- Destaque: `boost_band` enum (`none`, `destaque`, `topo`), `boost_until`
- Busca: `price_per_m2` (coluna gerada), `search_tsv tsvector` (português, sem acento)
- Controle: `is_sample` bool (dados de exemplo do seed)

Índices: GIST em `geom_public`; B-tree compostos em `(city_id, purpose, status)`, `(neighborhood_id, property_type, bedrooms)`; GIN em `search_tsv`; `(status, expires_at)` para o job de expiração.

**`listing_media`**: `id`, `listing_id`, `kind` enum (`photo`, `video`), `storage_path`, `position`, `width`, `height`, `duration_s`, `alt_text`, `dhash` bit(64), `sha256`, `poster_path` (capa do vídeo).

**`boosts`**: `id`, `listing_id`, `broker_id`, `band`, `week_start` (segunda-feira), `starts_at`, `ends_at` (+7 dias). Cota = `count(*) where broker_id = ? and week_start = semana_atual` comparada com `plans.weekly_boosts`.

**`price_stats`** (cache, recalculado pelo job diário e após cada publicação): `city_id`, `neighborhood_id`, `property_type`, `purpose`, `bedroom_bucket` (`0-1`, `2`, `3`, `4+`), `median_price_per_m2`, `p25`, `p75`, `sample_size`, `computed_at`. Chave única pela combinação.

### 5.4 Leads e consentimento

**`otp_challenges`**: `id`, `phone_e164`, `code_hash`, `purpose` (`lead`, `profile`), `attempts`, `expires_at` (10 min), `verified_at`, `ip_hash`.

**`leads`**: `id`, `listing_id`, `broker_id`, `agency_id`, `buyer_profile_id` (nulo se não logado), `buyer_name`, `buyer_phone_e164`, `phone_verified_at`, `message`, `status` enum (`new`, `contacted`, `visit_scheduled`, `lost`, `closed`), `duplicate_of` (agrupa leads do mesmo telefone para o mesmo corretor em 30 dias), `sender_is_broker` bool (o telefone pertence a um corretor cadastrado), `disputed_at`, `dispute_reason`, `dispute_status` (`open`, `accepted`, `rejected`), `source` (`listing`, `vitrine`, `feed`).

**`consents`**: `id`, `subject_phone_e164`, `profile_id` (nulo para visitante), `purpose` (`contact_by_broker`, `whatsapp_contact`, `marketing`, `terms`, `privacy`), `text_version`, `text_snapshot` (texto exato aceito), `granted_at`, `revoked_at`, `ip_hash`, `user_agent`, `lead_id`.

### 5.5 Comprador e investidor

**`favorites`**: `profile_id`, `listing_id` (PK composta).
**`saved_searches`**: `id`, `profile_id`, `name`, `filters` jsonb, `notify` bool, `last_notified_at`.
**`investor_alerts`**: `id`, `profile_id`, `city_id`, `property_types` text[], `purpose`, `min_price_cents`, `max_price_cents`, `min_discount_pct`, `active`, `last_run_at`.
**`alert_deliveries`**: `id`, `alert_kind` (`saved_search`, `investor`), `alert_id`, `listing_id`, `sent_at`. Evita mandar o mesmo imóvel duas vezes.

### 5.6 Moderação e métricas

**`reports`** (denúncias): `id`, `listing_id`, `reporter_profile_id`, `reason` enum (`fake`, `sold`, `wrong_price`, `wrong_photos`, `offensive`, `other`), `details`, `status` (`open`, `resolved`, `dismissed`), `resolved_by`, `resolution_note`.
**`duplicate_flags`**: `id`, `listing_id`, `other_listing_id`, `reason` (`address`, `photo`, `both`), `score`, `status` (`open`, `confirmed`, `dismissed`), `reviewed_by`. Nada é apagado automaticamente.
**`events`**: `id` bigserial, `listing_id`, `broker_id`, `type` (`view`, `contact_click`, `phone_reveal`, `share`, `favorite`, `video_view`), `session_hash`, `created_at`. Particionável por mês no futuro. Views agregadas: `listing_stats_weekly`.
**`notifications_log`**: e-mails enviados (expiração, alertas, CRECI aprovado), para auditoria e para o Passo 2.
**`rate_limits`**: `key`, `window_start`, `count`.
**`audit_log`**: ações do admin (aprovar CRECI, remover anúncio, mudar plano).

### 5.7 Row Level Security (resumo)

| Tabela | Leitura | Escrita |
| --- | --- | --- |
| `listings` | Público: só `status = 'active'` e **sem** `geom`, `street`, `number` exatos (expostos por uma *view* pública `listings_public`). Dono/admin: tudo | Dono (corretor) e admin da imobiliária; mudança de `status` para `active` só por função no servidor que confere o limite do plano |
| `listing_media` | Público se o imóvel está ativo | Dono do imóvel |
| `brokers` | Público: `slug`, nome, foto, bio, selo verificado. **Telefone nunca** é exposto pelo RLS | Próprio corretor (exceto `creci_status`, só admin) |
| `leads` | Corretor dono, admin da imobiliária, admin | Insert só pelo servidor depois do código conferido |
| `consents`, `otp_challenges`, `webhook_events`, `rate_limits` | Ninguém pelo cliente (só servidor) | Só servidor |
| `subscriptions`, `payments` | Dono | Só servidor (webhook) |
| `favorites`, `saved_searches`, `investor_alerts` | Dono | Dono |
| `reports` | Admin | Qualquer usuário logado cria |
| `events` | Corretor vê os do seus imóveis (agregados) | Insert por função `log_event` com rate limit |
| Tudo | Admin vê e edita (função `is_admin()`) | |

O telefone do corretor é entregue por uma rota do servidor **somente** depois que o comprador conferiu o código.

---

## 6. Regras de negócio (como vou implementar)

**Ordenação justa na busca**
1. A busca separa os resultados em três faixas, sempre nesta ordem e com rótulo visível: **Topo**, **Destaque**, **Demais anúncios**.
2. Um imóvel entra numa faixa paga enquanto tiver um destaque ativo (`boost_until > agora`). A faixa vem do plano do corretor (ver decisão em aberto 1).
3. Dentro de cada faixa, a ordem é a **relevância** para a busca: aderência aos filtros + texto + distância do centro do mapa + atualização recente (confirmado há pouco tempo pesa a favor). Se o usuário escolher "menor preço" ou "mais recentes", essa ordenação vale dentro de cada faixa.
4. Limite por página: até 3 anúncios "Topo" e 3 "Destaque" por página de 24 resultados, com rodízio entre os elegíveis. Assim os anúncios pagos não empurram os gratuitos para fora da primeira página.
5. Todos os anúncios ativos que batem com os filtros aparecem; nenhum é escondido por causa do plano. Um link "Como ordenamos" explica isso.

**Selo de preço** (`lib/domain/price-badge.ts`)
Comparáveis = imóveis ativos com mesmo `purpose`, `property_type`, `neighborhood_id` e mesma faixa de quartos (`0-1`, `2`, `3`, `4+`), excluindo o próprio imóvel. Menos de 5 → sem selo. Razão = preço/m² ÷ mediana: < 0,85 "abaixo da média"; 0,85 a 1,15 "na média"; > 1,15 "acima da média". O selo sempre mostra: "Comparado com N imóveis parecidos no bairro X; mediana R$ Y/m²". Desconto % = 1 − razão (usado nos alertas do investidor).

**Duplicados** (`lib/domain/dedup.ts`)
- Endereço: normaliza (minúsculas, sem acento, abreviações "R."→"rua", "Av."→"avenida", remove complemento) + mesmo número + área ±5% + mesmos quartos → suspeita.
- Fotos: dHash de cada foto; distância de Hamming ≤ 6 com foto de outro imóvel de **outro** corretor → suspeita.
- Roda ao publicar e ao trocar fotos; grava em `duplicate_flags`. Nada é apagado nem pausado automaticamente.

**Expiração**
Ao publicar ou clicar em "ainda disponível": `confirmed_at = agora`, `expires_at = agora + 30 dias`. Job diário: 3 dias antes, e-mail de lembrete; no vencimento, `status = 'paused'`, `paused_reason = 'expired'` e e-mail avisando. Reativar = confirmar disponibilidade.

**Limites do plano**
Ao publicar/reativar: conta anúncios `active` do corretor (ou da imobiliária) e compara com `max_active_listings`. No rebaixamento de plano, os anúncios excedentes **mais antigos** ficam ativos até o fim do período pago; depois, o corretor escolhe quais manter (os demais vão para `paused` com `paused_reason = 'plan_limit'`).

**Lead verificado**
Nome + telefone + mensagem + caixa de consentimento (texto versionado) → código de 6 dígitos (válido 10 min, 5 tentativas, máx. 3 envios por telefone/hora e 10 por IP/hora) → lead criado + consentimento gravado → comprador vê o telefone/WhatsApp do corretor. Mesmo telefone + mesmo corretor em 30 dias → agrupado no lead existente. Telefone de corretor cadastrado → marcado "contato de corretor". Contestação → fila do admin; se aceita, o lead não conta nas estatísticas.

**Programa Fundador**
Ao aprovar o CRECI, se `count(brokers where is_founder) < 100`, o corretor recebe assinatura `destaque` com `provider = 'founder'` por 3 meses (operação atômica com trava no banco para não passar de 100). O contador público = `100 − count(is_founder)`, lido do banco. Ao fim dos 3 meses, se não assinar, volta para o Grátis (com aviso por e-mail 7 dias antes).

**Alertas**
Comprador (busca salva) e plano Radar: job diário às 7h. Planos Investidor e Profissional: job a cada 5 minutos com os imóveis publicados desde a última execução. Tudo registrado em `alert_deliveries` para não repetir.

**LGPD**
Consentimentos versionados; página "Meus dados" com exportação (JSON) e exclusão da conta (anonimiza leads e eventos, apaga perfil, fotos e favoritos); IP guardado só como hash; telefone do corretor só depois da verificação.

---

## 7. Mapa de páginas e rotas

### Públicas
| Rota | Conteúdo | Fase |
| --- | --- | --- |
| `/` | Busca por cidade/bairro, destaques da cidade, chamada "Anuncie sem pagar por lead", contador real do Programa Fundador | 1 (contador na 3) |
| `/busca` | Filtros, lista + mapa (lado a lado no desktop, alternáveis no celular), ordenação, faixas Topo/Destaque, "salvar busca" | 1 (salvar na 4) |
| `/imovel/[id]-[slug]` | Galeria, vídeo, dados, mapa aproximado, selo de preço, outros imóveis do corretor, contato com verificação, denunciar | 1 (contato na 2, selo na 4) |
| `/c/[slug]` | Vitrine exclusiva do corretor (cabeçalho do corretor, só os imóveis dele, sem menu de busca geral) | 1 |
| `/c/[slug]/[imovel]` | Imóvel sem nenhum concorrente; botão "compartilhar" copia este link | 1 |
| `/i/[slug]` | Vitrine da imobiliária (todos os corretores dela) | 2 |
| `/feed` | Vídeos verticais em tela cheia, rolagem com encaixe, contato e favorito | 5 |
| `/planos` | Tabelas de corretores e investidores, Programa Fundador | 3 |
| `/para-corretores`, `/para-investidores` | Páginas de venda (sem depoimentos inventados) | 3 / 4 |
| `/como-ordenamos` | Explicação da ordenação justa | 1 |
| `/termos`, `/privacidade` | Rascunhos para revisão de advogado | 6 |
| `/[uf]/[cidade]`, `/[uf]/[cidade]/[bairro]` | Páginas de SEO geradas | 6 |
| `/entrar`, `/cadastrar`, `/recuperar-senha` | Supabase Auth (e-mail e senha + link mágico) | 1 |
| `/favoritos`, `/minhas-buscas`, `/meus-dados` | Área do comprador | 1 / 4 / 6 |

### Corretor e imobiliária (`/painel`)
| Rota | Conteúdo | Fase |
| --- | --- | --- |
| `/painel/onboarding` | Dados, CRECI + UF, foto, cidade, slug da vitrine | 2 |
| `/painel/imoveis` | Lista com status, "ainda disponível", destacar (cota), pausar, vendido | 2 |
| `/painel/imoveis/novo` e `/[id]/editar` | Etapas: dados → fotos/vídeo → IA → revisão → publicar | 2 |
| `/painel/leads` | Caixa de entrada, status, contestar | 2 |
| `/painel/estatisticas` | Visualizações, cliques, leads por imóvel e por semana | 2 |
| `/painel/assinatura` | Plano atual, trocar, cancelar, histórico de pagamentos | 3 |
| `/painel/equipe` | (Imobiliária) convidar corretores, distribuição de leads | 3 |

### Investidor (`/investidor`)
`/investidor/oportunidades` (4), `/investidor/alertas` (4), `/investidor/imovel/[id]` análise (4), `/investidor/assinatura` (3), `/investidor/exportar` CSV, só Profissional (4).

### Admin (`/admin`)
`/admin` métricas (5), `/admin/creci` fila (2, para destravar o fundador), `/admin/anuncios` moderação (5), `/admin/denuncias` (5), `/admin/duplicados` (5), `/admin/leads-contestados` (5), `/admin/usuarios` (5), `/admin/planos` (5).

### APIs e jobs
`POST /api/otp/send`, `POST /api/otp/verify` (2) · `POST /api/webhooks/asaas` (3) · `POST /api/ai/listing-copy` (2) · `POST /api/events` (1) · `/api/cron/expire-listings` diário, `/api/cron/price-stats` diário, `/api/cron/alerts-daily` diário, `/api/cron/alerts-immediate` a cada 5 min, `/api/cron/assinaturas` diário: trocas agendadas, vencimentos e fim do Fundador (3).

---

## 8. Testes

**Vitest** (`tests/unit`): limites por plano e rebaixamento; cota semanal de destaques; montagem das faixas e rodízio da ordenação; selo de preço (limiares exatos 0,85 e 1,15, menos de 5 comparáveis, faixas de quartos); normalização de endereço e dHash; agrupamento de leads duplicados; cálculo de expiração; contador do fundador; mapeamento dos webhooks do Asaas para status de assinatura.

**Playwright** (`tests/e2e`): visitante busca, filtra e abre um imóvel; vitrine `/c/[slug]` não mostra imóvel de outro corretor; contato com código (mock) cria lead; corretor cadastra imóvel com IA (resposta da IA simulada nos testes) e publica; limite do plano bloqueia o 6º anúncio no Grátis; checkout sandbox + webhook ativa plano; admin aprova CRECI.

Os testes nunca chamam a API da Anthropic nem o Asaas de verdade: usam implementações falsas dos provedores.

---

## 9. Entregas por fase (resumo)

| Fase | Entrega | Como você vai testar |
| --- | --- | --- |
| 1 | Projeto, auth, esquema + RLS, layout, home, busca + mapa, página do imóvel, vitrines, seed de 200 imóveis de exemplo em 2 cidades | `npm run dev`, navegar com os dados de exemplo; `npm test` |
| 2 | Onboarding + CRECI, cadastro com IA, limites, destaques, expiração, leads com código (mock), estatísticas | Criar um corretor, publicar, mandar um lead para si mesmo |
| 3 | Planos, checkout Asaas sandbox, webhooks, troca/cancelamento, Programa Fundador | Assinar com cartão de teste do sandbox e ver o plano mudar |
| 4 | Selo de preço, oportunidades, alertas, job de envio, análise por IA | Criar alerta e rodar o job manualmente |
| 5 | Feed de vídeos, painel admin, moderação, duplicados, denúncias | Subir vídeo, denunciar, moderar |
| 6 | Revisão de segurança, rate limits, validação de upload, SEO, imagens, termos/privacidade (rascunho), deploy na Vercel | Site no ar com URL da Vercel |

O seed: 200 imóveis com `is_sample = true`, título começando com "[EXEMPLO]", corretores fictícios com slug `exemplo-*`, fotos geradas localmente (sem imagens de terceiros), concentrados em poucos bairros para que haja pelo menos 5 comparáveis e o selo de preço apareça. Um comando `npm run seed:clear` apaga tudo que é exemplo.

---

## 10. Decisões tomadas (respostas de 05/12/2026)

1. **Destaque × plano:** aprovada a sugestão. Destacar dá 7 dias de evidência. Essencial: carrossel da home da cidade e feed, posição padrão na busca. Destaque: faixa "Destaque". Topo e Imobiliária: faixa "Topo". Sem destaque ativo, qualquer plano fica na faixa padrão.
2. **Cidades:** **São Paulo (capital)** é a cidade de lançamento e recebe a maior parte do seed (170 imóveis, em uns 12 bairros). Uma segunda cidade pequena no seed (**Campinas**, 30 imóveis) serve só para testar o que depende de várias cidades (filtro de cidade, alertas do investidor por cidade, páginas de SEO).
3. **Lead de imobiliária:** vai para o corretor responsável pelo anúncio. A imobiliária pode ativar o rodízio no painel da equipe (Fase 3).
4. **Dois tipos de anunciante:**
   - **Corretor** (CRECI aprovado pela moderação): planos da tabela original. Corretor sem CRECI aprovado pode montar anúncios, mas só publica depois da aprovação.
   - **Proprietário** (pessoa física anunciando o próprio imóvel): novo plano **Proprietário, R$ 39/mês, 1 anúncio ativo**, sem destaques, posição padrão, vídeo no feed não incluso. Exige CPF (o Asaas pede CPF para cobrar) e telefone verificado, e uma declaração de que é dono do imóvel. O anúncio passa pela moderação antes de ir ao ar e mostra o selo "Direto com o proprietário". Um CPF só pode ter uma assinatura de proprietário (evita corretor sem CRECI usando o plano barato para vários imóveis). Na busca há o filtro "Anunciado por: corretor / proprietário". Valor configurável.
   - No banco, o anúncio passa a apontar para o **anunciante** (`advertiser_id` → `profiles`) com `advertiser_kind` (`broker`, `owner`); as vitrines `/c/[slug]` continuam exclusivas de corretores.
5. **Aluguel:** entra no MVP. O selo de preço de aluguel compara o aluguel mensal por m² só com outros aluguéis.
6. **Repositório:** nome sugerido `portal-imoveis` (privado). Precisa ser criado pelo usuário no GitHub, porque esta sessão não tem acesso ao GitHub; até lá o trabalho fica salvo localmente com commits.

## 11. Riscos e custos a acompanhar

- **Vídeos** são o item mais caro. O Supabase grátis tem 1 GB de armazenamento e limite de 50 MB por arquivo. Proposta: vídeos de até 60 s e 50 MB, com capa gerada. Se o feed crescer, a interface de mídia permite mover os vídeos para Cloudflare Stream ou Mux.
- **Tiles do mapa e geocodificação**: trocar o OSM público e o Nominatim por um provedor comercial antes do lançamento (custo baixo, mas obrigatório pelos termos de uso).
- **IA**: com Sonnet 5.5 (US$ 2 por milhão de tokens de entrada e US$ 10 de saída), gerar título e descrição custa bem menos de R$ 0,10 por anúncio. Vou registrar o uso por corretor e limitar gerações por dia para evitar abuso.
- **CRECI**: não existe API nacional pública confiável; a verificação na Fase 2 é manual pelo admin, com link para a consulta do CRECI regional.
- **Asaas**: produção exige conta aprovada (CNPJ). O código não muda; só as variáveis de ambiente.
- **Jurídico**: termos, privacidade e o aviso "não é recomendação de investimento" serão rascunhos para revisão de advogado.
