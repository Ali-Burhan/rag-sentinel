-- Example schema for rag-sentinel's RLS mode.
-- Row-Level Security does the tenant isolation; rag-sentinel sets the session
-- variables it reads and adds a sensitivity/clearance guard on top.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS documents (
  id text PRIMARY KEY,
  tenant_id text NOT NULL,
  content text NOT NULL,
  sensitivity text NOT NULL DEFAULT 'public',
  required_role text,
  metadata jsonb NOT NULL DEFAULT '{}',
  embedding vector(3) NOT NULL
);

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents FORCE ROW LEVEL SECURITY;

-- Fail closed: current_setting(..., true) is NULL when rag-sentinel hasn't set
-- app.tenant_id for this transaction, and `tenant_id = NULL` never matches.
CREATE POLICY tenant_isolation ON documents
  USING (tenant_id = current_setting('app.tenant_id', true));

-- IMPORTANT: Postgres superusers (and the table owner, unless FORCE is set)
-- always bypass RLS. Your application must connect as an ordinary role that
-- only has the grants below — never as the bootstrap/admin user.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN PASSWORD 'app_user';
  END IF;
END
$$;

GRANT SELECT ON documents TO app_user;

-- A second table with the same shape but no RLS, for "policy" mode: no DB-level
-- policies exist yet, so rag-sentinel's PolicyFn is the only thing gating rows.
CREATE TABLE IF NOT EXISTS documents_policy (
  id text PRIMARY KEY,
  tenant_id text NOT NULL,
  content text NOT NULL,
  sensitivity text NOT NULL DEFAULT 'public',
  required_role text,
  metadata jsonb NOT NULL DEFAULT '{}',
  embedding vector(3) NOT NULL
);

GRANT SELECT ON documents_policy TO app_user;
