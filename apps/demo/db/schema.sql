-- Demo-only schema: a toy "company wiki" spanning two tenants and four
-- sensitivity levels, used to show rag-sentinel's RLS mode end to end.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS wiki_pages (
  id text PRIMARY KEY,
  tenant_id text NOT NULL,
  content text NOT NULL,
  sensitivity text NOT NULL DEFAULT 'public',
  required_role text,
  metadata jsonb NOT NULL DEFAULT '{}',
  embedding vector(64) NOT NULL
);

ALTER TABLE wiki_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE wiki_pages FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON wiki_pages;
CREATE POLICY tenant_isolation ON wiki_pages
  USING (tenant_id = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN PASSWORD 'app_user';
  END IF;
END
$$;

GRANT SELECT ON wiki_pages TO app_user;
