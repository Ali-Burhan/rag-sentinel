# Contributing

Thanks for considering a contribution to `rag-sentinel`.

## Setup

```bash
npm install
npm run db:up            # Postgres + pgvector in Docker, port 5544
npm run test:unit -w packages/core
npm run test:integration -w packages/core
npm run db:down
```

## Guidelines

- This is a security-shaped library — tests for any new enforcement path should
  include an integration test against real Postgres (`packages/core/test/integration`),
  not just a unit test with a mocked pool. "It type-checks" is not evidence it's safe.
- Keep identifiers (table/column names) and values (ids, roles, embeddings) on
  separate footing: identifiers come from developer-supplied config, values are
  always bound query parameters. Never string-concatenate a value into SQL.
- Run `npm run typecheck` and `npm run lint` before opening a PR.

## Reporting a security issue

Please don't open a public issue for a suspected vulnerability. Email
aliburhan.dev.ai@gmail.com instead.
