# Publicar o Quadra em produção

Guia passo a passo para colocar o site no ar na Vercel com o Supabase. Os itens marcados como **obrigatório** impedem o lançamento se ficarem de fora.

Tempo estimado: 1 a 2 horas, sem contar a revisão jurídica e a contratação dos serviços externos.

---

## 0. Antes de começar

Você vai precisar de contas em:

| Serviço | Para quê | Obrigatório |
|---|---|---|
| [Vercel](https://vercel.com) | Hospedagem do site e jobs agendados | Sim |
| [Supabase](https://supabase.com) | Banco de dados, contas e arquivos | Sim |
| [Resend](https://resend.com) (ou outro SMTP) | E-mails de confirmação, senha e avisos | Sim |
| [Asaas](https://www.asaas.com) | Cobrança dos planos | Sim, para cobrar |
| Meta Business (WhatsApp oficial) | Código de confirmação do celular e avisos aos anunciantes | **Sim** (ver passo 6) |
| [Anthropic](https://console.anthropic.com) | Busca com IA, sugestão de texto, análise de preço | Não (sem a chave o site usa textos prontos e a busca comum) |
| Provedor de mapas (MapTiler, Stadia Maps ou similar) | Imagens do mapa | Recomendado (ver passo 8) |
| Domínio próprio | Endereço do site | Recomendado |

**Chaves e senhas** só vão em **Vercel → Settings → Environment Variables** (ou no Vault do Supabase). Nunca no código, no chat ou em print.

---

## 1. Projeto no Supabase

1. Crie um projeto novo na região **South America (São Paulo)**. Guarde a senha do banco num gerenciador de senhas.
2. Em **Project Settings → API Keys**, anote a URL do projeto, a chave publicável (`sb_publishable_…`) e a chave secreta (`sb_secret_…`).
3. Em **Project Settings → Database → Connection string**, copie a URL do **Session pooler** (porta 5432). Ela é o `DATABASE_URL`.

As migrações (`supabase/migrations`) são aplicadas automaticamente no build da Vercel pelo `scripts/db-deploy.ts`. Se preferir aplicar à mão antes:

```bash
npx supabase link --project-ref SEU_PROJECT_REF
```

```bash
npx supabase db push
```

### Autenticação (Authentication)

1. **URL Configuration**
   - Site URL: `https://SEU-DOMINIO` (o endereço final do site).
   - Redirect URLs: `https://SEU-DOMINIO/auth/confirmar` e, se usar os endereços de preview da Vercel, `https://*-SEU-TIME.vercel.app/auth/confirmar`.
2. **Emails → SMTP Settings**: ligue o SMTP próprio com os dados do Resend (host `smtp.resend.com`, porta 465, usuário `resend`, senha = chave do Resend, remetente de um domínio verificado no Resend). **Obrigatório**: o envio padrão do Supabase só entrega para a equipe do projeto.
3. **Emails → Templates**: traduza os modelos de "Confirm signup" e "Reset password" para o português. Os links já apontam para o site.
4. **Providers → Email**: senha com mínimo de **8 caracteres**; deixe "Confirm email" ligado.
5. **Rate Limits**: aumente os limites por IP de login, cadastro e verificação (por exemplo para 1.000 por hora). **Obrigatório.** Todas as chamadas de login partem dos servidores da Vercel, então para o Supabase elas parecem vir de poucos IPs, e o limite padrão bloquearia todo mundo ao mesmo tempo. O próprio site já limita tentativas por pessoa (`AUTH_MAX_LOGINS_PER_IP`, `AUTH_MAX_SIGNUPS_PER_IP` e o limite por e-mail).

### Armazenamento (Storage)

Os buckets são criados pelas migrações, com limite de tamanho e de tipo de arquivo. Confira em **Storage** que `verification-docs` está como **privado**.

### Backups

No plano Pro, os backups diários são automáticos. Para recuperação a qualquer momento (PITR), ligue o complemento em **Database → Backups**.

---

## 2. Projeto na Vercel

1. **Add New → Project** e importe o repositório do GitHub.
2. Framework: Next.js (detectado). O build usa o script `vercel-build`, que aplica as migrações e depois roda `next build`.
3. A região das funções já está em `vercel.json` (`gru1`, São Paulo), perto do banco.
4. Não faça deploy ainda: configure as variáveis do passo 3.

---

## 3. Variáveis de ambiente (Vercel → Settings → Environment Variables)

Marque **Production** (e Preview, se for usar endereços de teste com outro banco).

### Site

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://SEU-DOMINIO` |
| `NEXT_PUBLIC_SITE_MODE` | `production` só no lançamento (passo 10). Até lá, deixe vazio: o site fica com a faixa "Versão de teste" e fora do Google |

### Supabase

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL do projeto |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | chave publicável |
| `SUPABASE_SECRET_KEY` | chave secreta (só servidor) |
| `DATABASE_URL` | URL do Session pooler |
| `HASH_SECRET` | texto aleatório (`openssl rand -hex 32`). Não troque depois: os códigos de CPF e IP guardados dependem dele |

### Segurança e jobs

| Variável | Valor |
|---|---|
| `CRON_SECRET` | texto aleatório longo (`openssl rand -hex 32`) |
| `ADMIN_EMAILS` | e-mails da equipe, separados por vírgula |
| `AUTH_MAX_LOGINS_PER_IP` | tentativas de login por IP a cada 10 minutos (padrão 30) |
| `AUTH_MAX_SIGNUPS_PER_IP` | contas novas por IP por hora (padrão 10) |
| `OTP_MAX_SENDS_PER_IP_HOUR` | códigos de celular por IP por hora (padrão 10) |

### E-mail

| Variável | Valor |
|---|---|
| `EMAIL_PROVIDER` | `resend` |
| `RESEND_API_KEY` | chave do Resend |
| `EMAIL_FROM` | `Quadra <avisos@SEU-DOMINIO>` (domínio verificado no Resend) |

### Pagamentos (Asaas)

| Variável | Valor |
|---|---|
| `ASAAS_API_URL` | `https://api.asaas.com/v3` (produção) |
| `ASAAS_API_KEY` | chave de produção |
| `ASAAS_WEBHOOK_TOKEN` | texto aleatório de 32 a 255 caracteres |

### IA (opcional)

| Variável | Valor |
|---|---|
| `ANTHROPIC_API_KEY` | chave da Anthropic. Defina um limite de gasto mensal no console da Anthropic |

### Textos legais

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_LEGAL_COMPANY` | razão social |
| `NEXT_PUBLIC_LEGAL_CNPJ` | CNPJ |
| `NEXT_PUBLIC_LEGAL_ADDRESS` | endereço da sede |
| `NEXT_PUBLIC_LEGAL_DPO_NAME` | nome do encarregado de dados (DPO) |
| `NEXT_PUBLIC_LEGAL_DPO_EMAIL` | e-mail do encarregado |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | e-mail de atendimento |
| `NEXT_PUBLIC_LEGAL_FORUM` | cidade e UF do foro |
| `NEXT_PUBLIC_LEGAL_REVIEWED` | `1` depois da revisão do advogado (tira o aviso de rascunho) |

### Mapa

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_MAP_TILE_URL` | URL de imagens do provedor contratado (passo 8) |
| `NEXT_PUBLIC_MAP_ATTRIBUTION` | créditos exigidos pelo provedor |

### Dados de exemplo

| Variável | Valor |
|---|---|
| `SEED_SAMPLE_DATA` | `1` só se quiser os 200 anúncios de exemplo num ambiente de teste. **Não use no banco de produção** |

---

## 4. Primeiro deploy

1. **Deployments → Redeploy** (ou um push na branch principal).
2. No log do build, confira as linhas `[db-deploy]` com as migrações aplicadas.
3. Abra o site, crie a sua conta e confirme pelo e-mail recebido.
4. Transforme a sua conta em conta da equipe: no Supabase, em **SQL Editor**, rode (com o seu e-mail):

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'SEU-EMAIL');
   ```

   Saia e entre de novo: o menu passa a mostrar `/admin`. Os e-mails de `ADMIN_EMAILS` recebem os avisos de filas novas (CRECI, visitantes, denúncias).

---

## 5. Domínio

1. **Vercel → Settings → Domains**: adicione `SEU-DOMINIO` e `www.SEU-DOMINIO` (redirecionando para o principal). Siga as instruções de DNS.
2. Atualize `NEXT_PUBLIC_SITE_URL`, a Site URL e as Redirect URLs do Supabase para o domínio final e faça novo deploy.
3. No Resend, verifique o domínio (registros SPF e DKIM) para os e-mails não caírem no spam.

---

## 6. WhatsApp: código de confirmação e avisos (obrigatório)

Na versão de teste o código aparece na tela. **Em modo produção o código simulado é desligado**, porque senão qualquer número passaria por "confirmado". O envio real é pelo WhatsApp oficial (Cloud API da Meta).

Siga o passo a passo em [`docs/WHATSAPP.md`](./WHATSAPP.md): conta Meta Business verificada, número, token permanente, os 4 modelos de mensagem, webhook e as variáveis `OTP_PROVIDER=whatsapp` e `WHATSAPP_*`. Comece cedo: a verificação da empresa e a aprovação dos modelos pela Meta podem levar alguns dias.

---

## 7. Asaas em produção

1. Na conta de produção do Asaas, gere a chave de API e configure as variáveis do passo 3.
2. Em **Integrações → Webhooks**, crie um webhook:
   - URL: `https://SEU-DOMINIO/api/webhooks/asaas`
   - Token de autenticação: o mesmo `ASAAS_WEBHOOK_TOKEN`
   - Envio sequencial; eventos `PAYMENT_*`, `SUBSCRIPTION_DELETED` e `SUBSCRIPTION_INACTIVATED`
3. Faça uma assinatura real de valor baixo e confira em `/painel/assinatura` que o plano foi ativado. Cancele em seguida.

---

## 8. Mapa e endereço

O servidor público de imagens do OpenStreetMap (`tile.openstreetmap.org`) **não pode ser usado por sites comerciais com tráfego**: as regras de uso proíbem. Antes de lançar:

1. Contrate um provedor de imagens de mapa (MapTiler, Stadia Maps, Thunderforest ou similar; vários têm cota gratuita).
2. Coloque a URL em `NEXT_PUBLIC_MAP_TILE_URL` e os créditos em `NEXT_PUBLIC_MAP_ATTRIBUTION`.
3. O domínio de `NEXT_PUBLIC_MAP_TILE_URL` entra sozinho na política de segurança (CSP). Só mexa em `src/lib/security/headers.ts` se o provedor usar mais de um domínio.

O endereço do anúncio vem do CEP (ViaCEP, gratuito) e o anunciante ajusta o ponto no mapa; não há geocodificador pago.

---

## 9. Jobs agendados

Os três jobs diários estão em `vercel.json` e passam a rodar sozinhos depois do deploy (expirar anúncios e apagar registros vencidos, renovar assinaturas, alertas). Confira em **Vercel → Settings → Cron Jobs**.

Para os alertas imediatos (a cada 5 minutos), siga a seção "Alertas imediatos" do README (pg_cron no Supabase).

---

## 10. Lançamento

Na ordem:

1. **Textos legais**: preencha as variáveis `NEXT_PUBLIC_LEGAL_*`, leve `/termos` e `/privacidade` (código em `src/app/(site)/termos` e `src/app/(site)/privacidade`) para revisão de um advogado e resolva todos os trechos marcados com `[REVISAR]`. Depois:
   - troque a `version` em `src/config/legal.ts` (os aceites novos ficam registrados com ela);
   - defina `NEXT_PUBLIC_LEGAL_REVIEWED=1`.
2. **Dados de exemplo**: se o banco de produção recebeu os dados de exemplo, apague-os (rode com o `DATABASE_URL` de produção no `.env.local`, numa máquina segura):

   ```bash
   npm run seed:clear
   ```

3. **Modo produção**: defina `NEXT_PUBLIC_SITE_MODE=production` e faça novo deploy. Isso:
   - tira a faixa "Versão de teste" e libera o site para o Google (`robots.txt` e `sitemap.xml`);
   - desliga o pagamento simulado, o código de celular simulado e a confirmação automática de conta.
4. **Google Search Console**: adicione o domínio e envie `https://SEU-DOMINIO/sitemap.xml`.
5. **Teste final** com uma conta nova: cadastro com e-mail, "Esqueci minha senha", pedido de contato com código no celular, assinatura, exclusão da conta em Conta → Privacidade e dados.

---

## 11. Depois do lançamento

- **Erros**: acompanhe em **Vercel → Logs**. As páginas de erro mostram um "código para o suporte" que é o mesmo do log.
- **Fila da equipe**: `/admin` (CRECI, visitantes, denúncias, duplicados, leads contestados).
- **Pedidos LGPD**: a pessoa baixa e exclui os próprios dados em `/conta/privacidade`. Pedidos por e-mail são atendidos em `/admin/usuarios` ("Excluir conta"). Prazo de resposta: 15 dias.
- **Registros de acesso**: o Marco Civil exige guardar registros de acesso por 6 meses. Confira se o plano da Vercel e do Supabase guarda os logs por esse prazo, ou envie os logs para um serviço de armazenamento (Log Drains da Vercel).
- **Custos de imagem**: a Vercel cobra por conversão de imagem. A configuração em `next.config.ts` usa um só formato e poucos tamanhos, e guarda cada versão por 31 dias.
