import pg from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __sentinelDemoPool: pg.Pool | undefined;
}

const DEFAULT_APP_URL = "postgresql://app_user:app_user@localhost:5544/sentinel";

/** Cached across hot reloads in dev so we don't open a new pool per request. */
export function getPool(): pg.Pool {
  if (!globalThis.__sentinelDemoPool) {
    globalThis.__sentinelDemoPool = new pg.Pool({
      connectionString: process.env.DEMO_DATABASE_URL ?? DEFAULT_APP_URL,
    });
  }
  return globalThis.__sentinelDemoPool;
}
