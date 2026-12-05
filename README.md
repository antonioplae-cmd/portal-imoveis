# [NOME DA PLATAFORMA]: portal de imóveis por assinatura

MVP de um portal de imóveis no modelo de assinatura: corretores, imobiliárias e proprietários pagam um valor fixo para anunciar, compradores navegam de graça e investidores assinam alertas de oportunidades.

- Especificação: [`PROMPT_SITE.md`](./PROMPT_SITE.md)
- Plano, esquema do banco e decisões: [`docs/FASE_0_PLANO.md`](./docs/FASE_0_PLANO.md)
- Para trocar o nome do site: `src/config/site.ts` (`SITE.name`)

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
| `npm run test:db` | Testes de segurança do banco (RLS); precisa do Supabase local com o seed |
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
src/lib/domain/        regras puras (ordenação por faixas etc.), testadas com Vitest
src/lib/data/          consultas ao banco (servidor)
src/app/(site)/        páginas do portal
src/app/c/[slug]/      vitrine exclusiva do corretor (sem concorrentes)
tests/                 unit (Vitest), db (RLS) e e2e (Playwright)
```

## Dados de exemplo

Todos os dados criados pelo seed são fictícios e marcados: `is_sample = true`, títulos com `[EXEMPLO]`, e-mails `@exemplo.invalid` e fotos ilustrativas geradas por código com a marca "IMAGEM ILUSTRATIVA · EXEMPLO". O seed se recusa a rodar contra um projeto remoto do Supabase.
