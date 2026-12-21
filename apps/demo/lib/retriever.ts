import { consoleAuditSink, createRetriever } from "rag-sentinel";
import { getPool } from "./db";

/**
 * RLS mode: the demo's wiki_pages table has a real Postgres RLS policy
 * (see apps/demo/db/schema.sql) gating rows by app.tenant_id. This retriever
 * just sets that session variable per request — enforcement lives in Postgres.
 */
export function getDemoRetriever() {
  return createRetriever({
    backend: {
      pool: getPool(),
      mode: "rls",
      table: { table: "wiki_pages" },
      sessionVars: (subject) => ({ "app.tenant_id": subject.tenantId ?? "" }),
    },
    auditSink: consoleAuditSink,
  });
}
