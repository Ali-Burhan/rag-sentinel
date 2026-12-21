# rag-sentinel

Permission-aware retrieval for RAG on **Postgres + pgvector**. Enforce row-level
access and sensitivity labels at query time — not with a filter bolted on after
the LLM already has the context.

[![CI](https://github.com/aliburhandev/rag-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/aliburhandev/rag-sentinel/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## The problem

Most RAG tutorials (and most RAG code in production) look like this:

```ts
const results = await vectorStore.similaritySearch(query, 8);
const answer = await llm.invoke(buildPrompt(query, results));
```

That's fine for a single-tenant demo over public docs. It quietly breaks the
moment your knowledge base has anything gated — a forum with private
channels, an internal wiki with HR docs, a support tool with per-customer
tickets. Two ways this goes wrong in practice:

1. **The vector store doesn't know who's asking.** Access control gets bolted
   on as a `.filter()` after the top-K is already chosen, so a restricted
   chunk can still displace a chunk the user *was* allowed to see out of the
   top-K — the user gets a worse answer shaped by content they never saw, or
   the filter is simply forgotten on one of the five code paths that call the
   retriever.
2. **Postgres Row-Level Security already solves this at the database layer**,
   but most RAG glue code (raw `pg` queries, LangChain/LlamaIndex vector
   store wrappers) opens a connection and runs the similarity search without
   ever setting the session context RLS policies depend on — so the
   policies you already wrote never fire.

`rag-sentinel` is a thin, auditable layer that makes the secure path the
easy path: it pushes your access rules into the same query as the similarity
search (so filtering and top-K selection can't be pulled apart), gives you a
sensitivity-label guard as defense-in-depth, and logs every retrieval so you
can prove what was and wasn't returned.

## How it works

```mermaid
flowchart LR
    A[Subject + Query] --> B[SentinelRetriever]
    B --> C{mode}
    C -->|rls| D[SET session vars\nvia set_config]
    C -->|policy| E[Inject predicate\ninto the SQL]
    D --> F[(Postgres + pgvector\nsimilarity search)]
    E --> F
    F --> G[Sensitivity guard\ndefense-in-depth]
    G --> H[Allowed chunks]
    G --> I[Blocked chunks]
    B --> J[Audit sink]
```

Two enforcement modes, pick the one that matches your setup:

- **`rls` mode** — you already have Postgres RLS policies on the table.
  `rag-sentinel` calls `set_config('app.tenant_id', ..., true)` (and whatever
  else your policies read) inside the *same transaction* as the similarity
  search, so your existing policies gate the rows. Enforcement lives in the
  database, where it can't be skipped by a code path that forgot to filter.
- **`policy` mode** — no RLS yet. You supply a `PolicyFn` that returns a
  parameterized SQL predicate (tenant match, role check, custom attribute
  rules — compose them with `combine()`); it's spliced into the `WHERE`
  clause of the same query that does the vector search, so there's no
  separate "filter after" step to forget.

On top of either mode, every chunk can carry a `sensitivity` label
(`public` / `internal` / `confidential` / `restricted`). The
`applySensitivityGuard` step re-checks it against the subject's `clearance`
after retrieval — independent of whatever SQL filtering already ran — and
flags when an answer's context spans more than one sensitivity level, so you
have a signal to act on (log it, warn in the prompt, whatever fits your
threat model). Every call also emits a structured `AuditEvent`: who asked,
a hash of what they asked, which chunks came back, which were blocked, and
how long it took.

## Quick start

```bash
npm install rag-sentinel pg
```

```ts
import { createRetriever, combine, tenantPredicate, rolePredicate } from "rag-sentinel";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const retriever = createRetriever({
  backend: {
    pool,
    mode: "policy",
    table: { table: "documents" }, // id, content, sensitivity, metadata, embedding columns
    policy: (subject) =>
      combine([tenantPredicate("tenant_id", subject), rolePredicate("required_role", subject)]),
  },
});

const subject = { id: "user_123", tenantId: "acme", roles: ["member"], clearance: "internal" as const };

const result = await retriever.retrieve(subject, {
  text: "what's our refund policy?",
  embedding: await embed("what's our refund policy?"), // bring your own embedder
  topK: 8,
});

result.chunks;           // what the subject is cleared to see, ranked by similarity
result.blocked;          // what matched but was withheld — useful for debugging, not for the prompt
result.mixedSensitivity; // true if the allowed set spans more than one sensitivity level
```

Prefer RLS? Swap the `backend` config:

```ts
const retriever = createRetriever({
  backend: {
    pool,
    mode: "rls",
    table: { table: "documents" },
    sessionVars: (subject) => ({ "app.tenant_id": subject.tenantId ?? "" }),
  },
});
```

...and make sure your table actually has a policy reading that setting —
see [`docker/schema.sql`](docker/schema.sql) for a complete, fail-closed
example (`FORCE ROW LEVEL SECURITY` + a policy that denies everything when
the session var isn't set, so a caller that forgets to pass a subject gets
zero rows instead of everything).

Using LangChain.js? `rag-sentinel/langchain` wraps a retriever as a
duck-typed `getRelevantDocuments()` so it drops into an existing chain
without pulling in `langchain` as a dependency of this package.

## Package layout

```
packages/core        the library (packages/core → published as "rag-sentinel")
apps/demo             multi-tenant demo app exercising both enforcement modes
docker/               docker-compose + schema.sql for local dev and tests
```

## Testing

Unit tests cover the policy predicate builder and sensitivity guard as pure
functions — no database needed:

```bash
npm run test:unit -w packages/core
```

Integration tests run the real thing against Postgres + pgvector in Docker:
they seed two tenants and four sensitivity levels, then assert that RLS mode
actually isolates tenants (including a fail-closed check with no session var
set), that the sensitivity guard blocks over-clearance chunks, and that
policy mode correctly gates role-restricted rows:

```bash
npm run db:up
npm run test:integration -w packages/core
npm run db:down
```

## Status

Early and focused: v0.1 covers Postgres/pgvector, two enforcement modes, the
sensitivity guard, and an audit hook. Not yet covered: other vector stores
(Pinecone, Chroma, Qdrant), a hosted/async audit sink, and a first-class
LlamaIndex adapter. Issues and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE).
