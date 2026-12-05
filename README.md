# [NOME DA PLATAFORMA]: portal de imóveis por assinatura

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

## Publicar na internet (Vercel + Supabase)

1. Crie o projeto na Vercel importando este repositório.
2. Em **Storage**, adicione o **Supabase** na região São Paulo e conecte ao projeto. A integração preenche as variáveis do banco.
3. Em **Settings → Environment Variables**, adicione:
   - `SEED_SAMPLE_DATA=1`, para criar os dados de exemplo no primeiro deploy;
   - `CRON_SECRET`, um texto aleatório longo;
   - `ADMIN_EMAILS`, os e-mails que recebem os avisos de CRECI para verificar;
   - opcionalmente `ANTHROPIC_API_KEY`, para a sugestão de texto com IA.
4. Clique em **Deploy**. O build roda `scripts/db-deploy.ts`, que aplica as migrações pendentes e, se pedido, cria os dados de exemplo.
5. No Supabase, em **Authentication → URL Configuration**, coloque o endereço da Vercel como Site URL.

A faixa "Versão de teste" e o bloqueio do Google ficam ligados até `NEXT_PUBLIC_SITE_MODE=production`.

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
| `comprador@exemplo.invalid` | Comprador |
| `ana@exemplo.invalid` | Corretora (plano Topo) |
| `karina@exemplo.invalid` | Imobiliária |
| `paulo@exemplo.invalid` | Proprietário |
| `investidor@exemplo.invalid` | Investidor |
| `admin@exemplo.invalid` | Administrador |

Painel do banco (Supabase Studio): http://127.0.0.1:54323 · E-mails de teste: http://127.0.0.1:54324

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
scripts/               seed e gerador de fotos ilustrativas
src/config/            nome do site, regras de negócio
src/lib/domain/        regras puras (faixas, CPF, telefone, CRECI, preço, dHash), testadas com Vitest
src/lib/data/          consultas ao banco (servidor)
src/lib/ai/            sugestão de título e descrição (Claude ou texto montado)
src/lib/otp/           código de verificação por telefone (simulado por enquanto)
src/lib/creci/         verificação do CRECI (manual; interface para automática)
src/app/(site)/        páginas do portal
src/app/(site)/painel/ painel do anunciante (cadastro, imóveis, contatos, estatísticas)
src/app/(site)/admin/  verificação de CRECI e moderação
src/app/c/[slug]/      vitrine exclusiva do corretor (sem concorrentes)
tests/                 unit (Vitest), db (RLS) e e2e (Playwright)
```

## Dados de exemplo

Todos os dados criados pelo seed são fictícios e marcados: `is_sample = true`, títulos com `[EXEMPLO]`, e-mails `@exemplo.invalid` e fotos ilustrativas geradas por código com a marca "IMAGEM ILUSTRATIVA · EXEMPLO". O seed se recusa a rodar contra um projeto remoto do Supabase, a não ser que `SEED_ALLOW_REMOTE=1` (usado só no deploy da versão de teste).
