# CAN Catalog — testes automatizados

A suíte é dividida em quatro camadas:

- **Vitest:** testes unitários de funções puras e regras locais.
- **Playwright:** navegação real no Chromium, formulários e proteção visual das rotas.
- **Supabase local:** PostgreSQL/Auth isolados, inicializados pelo Supabase CLI e Docker.
- **pgTAP:** assertions SQL para RLS, grants, autoria, auditoria e compatibilidade das migrations.

## Requisitos locais

- Node.js 22 ou superior.
- npm.
- Docker Desktop (Windows/macOS) ou Docker Engine (Linux).
- Supabase CLI.

## Primeira instalação

Na raiz do repositório:

```bash
npm install
npx playwright install chromium
```

O `npm install` atualiza o `package-lock.json` com as novas dependências. Mantenha esse arquivo no commit.

## Testes unitários e de segurança

```bash
npm run test:unit
npm run test:security
```

Os testes unitários não precisam do Supabase nem do Docker.

## Banco local e pgTAP

Inicie o Supabase local e aplique as migrations somente no banco descartável local:

```bash
npx supabase start
npx supabase db reset
npm run test:db
```

O comando `db reset` recria o banco local. Não use `--remote`, não conecte o CLI ao projeto de produção e não execute estes testes contra o banco hospedado.

## Testes E2E

O app precisa apontar para o Supabase local. Consulte os valores locais com:

```bash
npx supabase status -o env
```

Crie/edite `.env.local` na raiz, usando os valores locais retornados pelo CLI:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=COLE_A_ANON_KEY_LOCAL
```

Depois execute:

```bash
npm run test:e2e
```

O Playwright inicia o Vite automaticamente na porta 4173. Para abrir o relatório:

```bash
npx playwright show-report
```

## GitHub Actions

Em cada push/PR, o CI executa build, Vitest, testes de segurança existentes, análise de dependências, testes pgTAP e E2E no Supabase local. O job E2E usa apenas as chaves temporárias geradas pelo stack local do runner.

Capturas, vídeos, traces e relatório HTML do Playwright são publicados como artefatos quando a execução termina.

## Limites atuais dos cenários

Os E2E iniciais verificam catálogo público, tela de login, credenciais inválidas e bloqueio das rotas administrativas sem sessão. Os testes SQL existentes cobrem as permissões reais do banco, auditoria e integridade das migrations.

Ainda não há cenário E2E de login administrativo válido nem CRUD completo de produtos/vendas/despesas: isso exige fixtures de administrador e dados de teste dedicados, com limpeza transacional. A InfinitePay é validada nesta etapa por testes unitários do domínio/URL; não são criados links reais nem iniciadas cobranças.
