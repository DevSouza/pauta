# Pauta

Plataforma para documentar discussões e decisões de equipes: discussões em Markdown (com diagramas Mermaid), status aberta/fechada, responsável e grupos privados com papéis.

A especificação completa está em [`proposta.md`](proposta.md).

## Rodando localmente

Requer Node.js 22 ou superior e Docker.

```bash
npm install
npm run dev   # sobe Postgres e Mailpit, roda as migrations pendentes e inicia o Next.js
```

Abra http://localhost:3000. A saúde do banco aparece em http://localhost:3000/api/v1/status.

## Infra local

Definida em `infra/docker-compose.development.yml` (projeto Compose `pauta`). As variáveis de conexão estão em `.env.development`.

| Serviço    | Endereço no host      | Uso                                                                                                    |
| ---------- | --------------------- | ------------------------------------------------------------------------------------------------------ |
| PostgreSQL | `localhost:5435`      | Bancos `pauta` (desenvolvimento) e `pauta_test` (testes). Usuário `local_user`, senha `local_password` |
| Mailpit    | SMTP `localhost:1026` | Recebe todo e-mail enviado pelo app; nada sai para a internet                                          |
| Mailpit    | http://localhost:8026 | Caixa de entrada no navegador e API HTTP                                                               |

As portas não colidem com as de um projeto anterior, então os dois projetos podem rodar ao mesmo tempo.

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
| `npm run lint:eslint:check`                         | ESLint                                                 |
| `npm run lint:prettier:check` / `lint:prettier:fix` | Prettier (indentação e largura vêm do `.editorconfig`) |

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

**Deploy na Vercel:** configure o _Build Command_ como `npm run migrations:deploy && npm run build`, com `DATABASE_URL` (URL com pooling do Neon) e `DIRECT_URL` (URL direta) nas variáveis de ambiente.

## Estrutura

```
app/
  layout.js        Layout raiz: fontes, script de tema (evita "piscar") e <Providers>
  providers.js     Client component com ColorModeProvider + BaseStyles do Primer
  globals.css      Base de estilos herdada de um projeto anterior (tokens, Primer + Tailwind)
  page.js          Landing page
  api/v1/
    status/        GET: saúde da aplicação e do banco
    migrations/    GET/POST: listar e rodar migrations (desligado em produção)
components/
  layout/          BrandLogo, ColorModeToggle
  landing/         Componentes da landing (DiscussionDemo, ícones)
hooks/
  useColorMode.js  Tema claro/escuro sobre o color mode do Primer
infra/
  database.js      Acesso ao Postgres (pg)
  errors.js        Erros públicos da API
  controller.js    controller.handle(): tratamento de erro dos Route Handlers
  migrations/      Migrations (node-pg-migrate)
  docker-compose.development.yml
models/
  migrator.js      Roda as migrations pelo código
```

## Estilos

A identidade visual segue a do devsouza.com.br:

- **Tokens semânticos** (`--bg`, `--surface`, `--surface-2`, `--border`, `--fg`, `--muted`, `--accent`, `--brand`...) definidos em `[data-color-mode="light"]` e `[data-color-mode="dark"]`. Eles alimentam as classes do Tailwind (`bg-surface`, `text-muted`...) **e** os tokens funcionais do Primer (`--bgColor-default`, `--button-primary-*`...). Um componente do Primer e uma div com Tailwind lado a lado nunca divergem de tom.
- **Modo escuro**: a variante `dark:` do Tailwind segue o `data-color-mode` do `<html>`, o mesmo atributo que o Primer usa.
- **Utilitários**: `card`, `card-hover`, `chip`, `btn-primary`, `btn-secondary`, `eyebrow`, `tabular` e a animação `enter`.
- **Dentro do app**, prefira os componentes do Primer (`Button`, `TextInput`, `Dialog`...), que já usam a paleta. `btn-primary`/`btn-secondary` são para páginas públicas (landing, autenticação).
