import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";
import { PgRetriever } from "../../src/adapters/pg.js";
import { SentinelRetriever } from "../../src/retriever.js";
import { combine, rolePredicate, tenantPredicate } from "../../src/policy.js";
import { InMemoryAuditSink } from "../../src/audit.js";
import type { Subject } from "../../src/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = readFileSync(join(__dirname, "../../../../docker/schema.sql"), "utf8");

const ADMIN_CONNECTION_STRING =
  process.env.SENTINEL_TEST_DATABASE_URL ?? "postgresql://sentinel:sentinel@localhost:5544/sentinel";

// Schema setup and seeding run as the superuser; the retriever itself must connect
// as an ordinary role, since Postgres superusers always bypass Row-Level Security.
const APP_CONNECTION_STRING =
  process.env.SENTINEL_TEST_APP_DATABASE_URL ?? "postgresql://app_user:app_user@localhost:5544/sentinel";

const adminPool = new pg.Pool({ connectionString: ADMIN_CONNECTION_STRING });
const pool = new pg.Pool({ connectionString: APP_CONNECTION_STRING });

const DOCS = [
  { id: "acme-public", tenant: "acme", sensitivity: "public", role: null, vec: [1, 0, 0] },
  { id: "acme-internal", tenant: "acme", sensitivity: "internal", role: null, vec: [0.95, 0.05, 0] },
  { id: "acme-confidential", tenant: "acme", sensitivity: "confidential", role: "admin", vec: [0.9, 0.1, 0] },
  { id: "globex-public", tenant: "globex", sensitivity: "public", role: null, vec: [1, 0, 0] },
] as const;

before(async () => {
  await adminPool.query("DROP TABLE IF EXISTS documents CASCADE");
  await adminPool.query("DROP TABLE IF EXISTS documents_policy CASCADE");
  await adminPool.query(SCHEMA_SQL);
  for (const table of ["documents", "documents_policy"]) {
    for (const doc of DOCS) {
      await adminPool.query(
        `INSERT INTO ${table} (id, tenant_id, content, sensitivity, required_role, embedding)
         VALUES ($1, $2, $3, $4, $5, $6::vector)`,
        [doc.id, doc.tenant, `content for ${doc.id}`, doc.sensitivity, doc.role, JSON.stringify(doc.vec)],
      );
    }
  }
});

after(async () => {
  await pool.end();
  await adminPool.end();
});

test("RLS mode: isolates tenants at the database level and fails closed with no session var", async () => {
  const retriever = new PgRetriever({
    pool,
    mode: "rls",
    table: { table: "documents" },
    sessionVars: () => ({}), // deliberately does NOT set app.tenant_id
  });

  const subject: Subject = { id: "u1", roles: [], tenantId: "acme" };
  const rows = await retriever.retrieve(subject, { text: "test", embedding: [1, 0, 0], topK: 10 });

  assert.equal(rows.length, 0, "fails closed when no tenant session var is set, even for a real tenant id");
});

test("RLS mode: a subject only ever sees their own tenant's rows", async () => {
  const retriever = new PgRetriever({
    pool,
    mode: "rls",
    table: { table: "documents" },
    sessionVars: (subject) => ({ "app.tenant_id": subject.tenantId ?? "" }),
  });

  const acmeSubject: Subject = { id: "u1", roles: [], tenantId: "acme" };
  const acmeRows = await retriever.retrieve(acmeSubject, { text: "test", embedding: [1, 0, 0], topK: 10 });
  assert.deepEqual(
    acmeRows.map((r) => r.id).sort(),
    ["acme-confidential", "acme-internal", "acme-public"],
  );

  const globexSubject: Subject = { id: "u2", roles: [], tenantId: "globex" };
  const globexRows = await retriever.retrieve(globexSubject, { text: "test", embedding: [1, 0, 0], topK: 10 });
  assert.deepEqual(
    globexRows.map((r) => r.id),
    ["globex-public"],
  );
});

test("end-to-end: RLS isolates tenants, the sensitivity guard enforces clearance within the tenant, and audit records every call", async () => {
  const auditSink = new InMemoryAuditSink();
  const retriever = new SentinelRetriever({
    backend: {
      pool,
      mode: "rls",
      table: { table: "documents" },
      sessionVars: (subject) => ({ "app.tenant_id": subject.tenantId ?? "" }),
    },
    auditSink,
  });

  const juniorAcmeEmployee: Subject = { id: "u1", roles: ["member"], tenantId: "acme", clearance: "internal" };
  const result = await retriever.retrieve(juniorAcmeEmployee, {
    text: "what's in the handbook?",
    embedding: [1, 0, 0],
    topK: 10,
  });

  assert.deepEqual(result.chunks.map((c) => c.id).sort(), ["acme-internal", "acme-public"]);
  assert.deepEqual(result.blocked.map((c) => c.id), ["acme-confidential"]);
  assert.equal(result.mixedSensitivity, true);

  assert.equal(auditSink.events.length, 1);
  assert.equal(auditSink.events[0]!.subjectId, "u1");
  assert.equal(auditSink.events[0]!.mode, "rls");
  assert.deepEqual(auditSink.events[0]!.blockedChunkIds, ["acme-confidential"]);
});

test("policy mode: a role-gated predicate excludes confidential rows for non-admins without RLS", async () => {
  const retriever = new PgRetriever({
    pool,
    mode: "policy",
    table: { table: "documents_policy" },
    policy: (subject) => combine([tenantPredicate("tenant_id", subject), rolePredicate("required_role", subject)]),
  });

  const member: Subject = { id: "u1", roles: ["member"], tenantId: "acme" };
  const memberRows = await retriever.retrieve(member, { text: "test", embedding: [1, 0, 0], topK: 10 });
  assert.deepEqual(
    memberRows.map((r) => r.id).sort(),
    ["acme-internal", "acme-public"],
  );

  const admin: Subject = { id: "u2", roles: ["admin"], tenantId: "acme" };
  const adminRows = await retriever.retrieve(admin, { text: "test", embedding: [1, 0, 0], topK: 10 });
  assert.deepEqual(
    adminRows.map((r) => r.id).sort(),
    ["acme-confidential", "acme-internal", "acme-public"],
  );
});
