# Pauta

Plataforma para documentar discussões e decisões de equipes: discussões em Markdown (com diagramas Mermaid), status aberta/fechada, responsável e grupos privados com papéis.

- Especificação do produto: [`proposta.md`](proposta.md) (o que está marcado ✅ já está implementado).
- Arquitetura, API, segurança e UI: [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).
- Como o MVP foi dividido entre agentes: [`docs/PLANO-DE-DESENVOLVIMENTO.md`](docs/PLANO-DE-DESENVOLVIMENTO.md).

## Telas

Os dados das capturas são fictícios.

**Discussões do grupo**, com status, atribuídos, tags e filtros.

![Lista de discussões do grupo Financeiro](docs/screenshots/discussoes.png)

**Discussão** em Markdown com diagrama Mermaid, caixinhas de tarefa, menções e citação de outra discussão.

![Discussão sobre o fluxo de aprovação de reembolsos](docs/screenshots/discussao.png)

| Grupos                                          | Membros e papéis                                                |
| ----------------------------------------------- | --------------------------------------------------------------- |
| ![Lista de grupos](docs/screenshots/grupos.png) | ![Membros do grupo e seus papéis](docs/screenshots/membros.png) |

| Tema escuro                                                        | No celular                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| ![Discussão no tema escuro](docs/screenshots/discussao-escura.png) | <img src="docs/screenshots/celular.png" alt="Discussão no celular" width="260"> |

## O que já funciona (MVP)

- **Conta:** cadastro com confirmação de e-mail, login, sessões ativas, recuperação e troca de senha, perfil (nome, username e e-mail), exclusão de conta com reativação em até 30 dias e anonimização depois.
- **Grupos:** grupos privados, papéis (Leitor, Comentarista, Escritor, Administrador), convites por e-mail, arquivar, lixeira com restauração em 30 dias.
- **Discussões:** Markdown com Mermaid, número `#N` por grupo, status aberta/fechada, responsável, filtros e busca, comentários com moderação.
- **IA:** conector MCP (OAuth) para a própria IA da pessoa ler, buscar, escrever e comentar discussões; a URL fica em Conta > Conexões.
- **Interface:** pt-BR, funciona no celular, tema claro e escuro.

## Rodando localmente

Requer Node.js 22 ou superior e Docker.

```bash
npm install
npm run dev   # sobe Postgres e Mailpit, roda as migrations pendentes e inicia o Next.js
```

Abra http://localhost:3000. A saúde do banco aparece em http://localhost:3000/api/v1/status. Os e-mails (confirmação, convites, recuperação de senha) chegam no Mailpit: http://localhost:8026.

## Infra local

Definida em `infra/docker-compose.development.yml` (projeto Compose `pauta`). As variáveis estão em `.env.development` (só valores de desenvolvimento, sem segredos).

| Serviço    | Endereço no host      | Uso                                                                                                                              |
| ---------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL | `localhost:5435`      | Banco `pauta` (desenvolvimento) e `pauta_test_N` (testes, criados automaticamente). Usuário `local_user`, senha `local_password` |
| Mailpit    | SMTP `localhost:1026` | Recebe todo e-mail enviado pelo app; nada sai para a internet                                                                    |
| Mailpit    | http://localhost:8026 | Caixa de entrada no navegador e API HTTP                                                                                         |

Em produção nada disso sobe: o banco é o Neon e o e-mail é o Resend.

| Script                   | O que faz                                                    |
| ------------------------ | ------------------------------------------------------------ |
| `npm run services:up`    | Sobe a infra e espera os healthchecks                        |
| `npm run services:stop`  | Para os containers (mantém os dados)                         |
| `npm run services:down`  | Remove os containers (mantém o volume do banco)              |
| `npm run services:reset` | Remove containers **e** volume: banco zerado no próximo `up` |

## Scripts do app

| Script                                              | O que faz                                              |
| --------------------------------------------------- | ------------------------------------------------------ |
| `npm run dev`                                       | Sobe a infra, roda as migrations e inicia o Next.js    |
| `npm run build`                                     | Build de produção                                      |
| `npm run start`                                     | Sobe o build de produção                               |
| `npm test` / `npm run test:watch`                   | Testes de integração (ver "Testes")                    |
| `npm run lint:eslint:check`                         | ESLint                                                 |
| `npm run lint:prettier:check` / `lint:prettier:fix` | Prettier (indentação e largura vêm do `.editorconfig`) |

## Testes

Testes de integração por HTTP contra um `next dev`, como no clone-tabnews, **isolados por slot**: cada `TEST_SLOT` usa a própria porta (`3100 + N`), o próprio banco (`pauta_test_N`) e a própria pasta de build (`.next-test-N`). Assim várias suítes rodam ao mesmo tempo sem interferir umas nas outras nem no `npm run dev`.

```bash
TEST_SLOT=1 npm test                                  # suíte completa (~5 min)
TEST_SLOT=1 npm test -- tests/integration/account     # só uma pasta
TEST_SLOT=2 npm run test:watch
```

No PowerShell: `$env:TEST_SLOT=1; npm test`. `npm test` sobe a infra Docker, cria o banco do slot, sobe o `next dev` do slot e roda o Jest. O log do servidor fica em `.test-logs/next-dev-slot-N.log`. Helpers e regras dos testes: `docs/ARQUITETURA.md`, seção "Testes".

## Banco de dados

Sem ORM: driver [`pg`](https://node-postgres.com) direto e SQL escrito à mão, no mesmo padrão do clone-tabnews.

- `infra/database.js` expõe `query(queryObject)`, `transaction(callback)` e `getNewClient()`. Cada operação abre e fecha o próprio client.
- Sempre passe valores como parâmetros, nunca concatenados na string:

    ```js
    const result = await database.query({
        text: "SELECT id, username FROM users WHERE email = $1;",
        values: [email],
    });
    ```

- Falha de conexão ou de query vira `ServiceError` (503). Os erros públicos ficam em `infra/errors.js`.

### Migrations

Ficam em `infra/migrations` e são escritas com o [node-pg-migrate](https://salsita.github.io/node-pg-migrate/).

| Script                      | O que faz                                                                  |
| --------------------------- | -------------------------------------------------------------------------- |
| `npm run migrations:create` | Cria uma migration nova: `npm run migrations:create -- create-users`       |
| `npm run migrations:up`     | Roda as pendentes no banco local (`.env.development`)                      |
| `npm run migrations:deploy` | Roda as pendentes usando `DIRECT_URL` do ambiente. Para o deploy na Vercel |

Em desenvolvimento também dá para usar o endpoint `GET/POST /api/v1/migrations` (listar e rodar), útil para os testes de integração. Em produção ele responde 403.

## Rotinas agendadas

`GET /api/v1/cron/daily` roda uma vez por dia (06:00 UTC, configurado em `vercel.json`): anonimiza contas desativadas há 30 dias, apaga de vez grupos na lixeira há 30 dias, marca convites vencidos e limpa sessões, links de e-mail, janelas de rate limit e tokens de aplicativos conectados vencidos. Exige `Authorization: Bearer <CRON_SECRET>`; a Vercel manda esse header sozinha. Para rodar em desenvolvimento:

```bash
curl -H "Authorization: Bearer dev-cron-secret" http://localhost:3000/api/v1/cron/daily
```

## Deploy na Vercel

O `vercel.json` já define o _Build Command_ (`npm run migrations:deploy && npm run build`) e o cron. Configure as variáveis de ambiente do projeto:

| Variável            | Valor                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | URL **com pooling** do Neon (host com `-pooler`), usada pelo app                                                                                                          |
| `DIRECT_URL`        | URL **direta** do Neon, usada pelas migrations (o advisory lock não passa pelo pooler)                                                                                    |
| `APP_URL`           | URL pública do app, ex.: `https://pauta.exemplo.com` (links dos e-mails, checagem de CSRF e endereços do OAuth/MCP: precisa ser exatamente o domínio que as pessoas usam) |
| `EMAIL_TRANSPORT`   | `resend`                                                                                                                                                                  |
| `RESEND_API_KEY`    | Chave da API do Resend                                                                                                                                                    |
| `EMAIL_FROM`        | Remetente verificado no Resend, ex.: `Pauta <nao-responda@pauta.exemplo.com>`                                                                                             |
| `CRON_SECRET`       | Segredo aleatório longo (ex.: `openssl rand -hex 32`); sem ele, a rota de cron recusa tudo                                                                                |
| `VAPID_PUBLIC_KEY`  | Chave pública VAPID das notificações push (gere o par com `npx web-push generate-vapid-keys`)                                                                             |
| `VAPID_PRIVATE_KEY` | Chave privada VAPID (segredo). Sem as três variáveis VAPID, o push fica desligado                                                                                         |
| `VAPID_SUBJECT`     | Contato exigido pelos serviços de push, ex.: `mailto:contato@pauta.exemplo.com`                                                                                           |

Não defina `TRUST_PROXY_HEADERS` na Vercel: lá o IP do cliente já vem de headers que a própria plataforma preenche (`VERCEL=1`). Fora da Vercel, só ligue essa variável atrás de um proxy que sobrescreva `x-real-ip`/`x-forwarded-for`.

## Estrutura

```
app/
  layout.js            Layout raiz: fontes, script de tema (evita "piscar") e <Providers>
  page.js              Landing page
  (auth)/              Entrar, cadastro, recuperar/redefinir senha, confirmar e-mail
  (app)/               Área logada: grupos, discussões, membros, configurações, lixeira, convites, conta
  convites/[token]/    Página pública de um convite recebido por e-mail
  api/v1/              API (Route Handlers): conta, sessões, grupos, convites, discussões, comentários, cron
  not-found.js, error.js
components/            layout/, ui/, markdown/, account/, groups/, discussions/, landing/
hooks/                 useUser, useColorMode, useDocumentTitle, hooks por área
lib/                   api.js (cliente da API), safeNext.js (redirecionamento seguro)
emails/                Textos dos e-mails (conta e convites)
infra/                 database, errors, controller, validation, email, cron, migrations, docker-compose
models/                Regras de negócio e SQL (user, account, session, group, membership, invitation, discussion, comment, maintenance...)
tests/                 orchestrator.js e testes de integração por área
proxy.js               Redireciona para /entrar as páginas logadas sem cookie de sessão
vercel.json            Build Command e cron
```

## Estilos

A identidade visual segue a do devsouza.com.br:

- **Tokens semânticos** (`--bg`, `--surface`, `--surface-2`, `--border`, `--fg`, `--muted`, `--accent`, `--brand`...) definidos em `[data-color-mode="light"]` e `[data-color-mode="dark"]`. Eles alimentam as classes do Tailwind (`bg-surface`, `text-muted`...) **e** os tokens funcionais do Primer (`--bgColor-default`, `--button-primary-*`...). Um componente do Primer e uma div com Tailwind lado a lado nunca divergem de tom.
- **Modo escuro**: a variante `dark:` do Tailwind segue o `data-color-mode` do `<html>`, o mesmo atributo que o Primer usa.
- **Utilitários**: `card`, `card-hover`, `chip`, `btn-primary`, `btn-secondary`, `eyebrow`, `tabular` e a animação `enter`.
- **Dentro do app**, prefira os componentes do Primer (`Button`, `TextInput`, `Dialog`...), que já usam a paleta. `btn-primary`/`btn-secondary` são para páginas públicas (landing, autenticação). Componentes compartilhados: `docs/ARQUITETURA.md`, seção "UI".
