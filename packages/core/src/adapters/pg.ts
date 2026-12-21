import type { Pool, PoolClient } from "pg";
import type { Chunk, PolicyFn, RetrievalQuery, Subject } from "../types.js";

export interface PgTableConfig {
  table: string;
  idColumn?: string;
  contentColumn?: string;
  embeddingColumn?: string;
  sensitivityColumn?: string;
  metadataColumn?: string;
}

export type PgRetrieverMode = "rls" | "policy";

interface PgRetrieverBaseOptions {
  pool: Pool;
  table: PgTableConfig;
  /** Default top-K when a query doesn't specify one. */
  defaultTopK?: number;
}

interface PgRetrieverRlsOptions extends PgRetrieverBaseOptions {
  mode: "rls";
  /**
   * Maps a subject to Postgres session settings (e.g. `{ "app.tenant_id": subject.tenantId }`)
   * applied via `set_config(key, value, true)` inside the same transaction as the query, so your
   * existing Row-Level Security policies gate the rows. This is the recommended mode: enforcement
   * lives in the database, not in application code.
   */
  sessionVars: (subject: Subject) => Record<string, string>;
  policy?: undefined;
}

interface PgRetrieverPolicyOptions extends PgRetrieverBaseOptions {
  mode: "policy";
  /**
   * Builds the WHERE-clause predicate for a subject, spliced directly into the similarity
   * search so filtering and top-K selection happen in the same query — never post-filtered.
   * Use this when RLS isn't set up on the table yet.
   */
  policy: PolicyFn;
  sessionVars?: undefined;
}

export type PgRetrieverOptions = PgRetrieverRlsOptions | PgRetrieverPolicyOptions;

/**
 * Permission-aware similarity search over a Postgres + pgvector table.
 *
 * Table/column names come from `options.table`, which is developer-supplied configuration,
 * not end-user input — they're interpolated directly into SQL the same way an ORM's table
 * mapping would be. Every value that could originate from a subject or query (tenant ids,
 * roles, embeddings, topK) is always passed as a bound parameter, never concatenated.
 */
export class PgRetriever {
  constructor(private readonly options: PgRetrieverOptions) {}

  get mode(): PgRetrieverMode {
    return this.options.mode;
  }

  async retrieve(subject: Subject, query: RetrievalQuery): Promise<Chunk[]> {
    const client = await this.options.pool.connect();
    try {
      await client.query("BEGIN");
      if (this.options.mode === "rls") {
        await this.applySessionVars(client, this.options.sessionVars(subject));
      }
      const { sql, params } = this.buildQuery(subject, query);
      const result = await client.query(sql, params);
      await client.query("COMMIT");
      return result.rows.map((row) => this.rowToChunk(row));
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  private async applySessionVars(client: PoolClient, vars: Record<string, string>): Promise<void> {
    for (const [key, value] of Object.entries(vars)) {
      await client.query("SELECT set_config($1, $2, true)", [key, value]);
    }
  }

  private buildQuery(subject: Subject, query: RetrievalQuery): { sql: string; params: unknown[] } {
    const t = this.options.table;
    const idCol = t.idColumn ?? "id";
    const contentCol = t.contentColumn ?? "content";
    const embeddingCol = t.embeddingColumn ?? "embedding";
    const sensitivityCol = t.sensitivityColumn ?? "sensitivity";
    const metadataCol = t.metadataColumn ?? "metadata";
    const topK = query.topK ?? this.options.defaultTopK ?? 8;

    const params: unknown[] = [JSON.stringify(query.embedding)];
    let where = "";

    if (this.options.mode === "policy") {
      const predicate = this.options.policy(subject);
      const offset = params.length;
      const sql = predicate.sql.replace(/\$(\d+)/g, (_match, group: string) => `$${offset + Number(group)}`);
      params.push(...predicate.params);
      where = `WHERE ${sql}`;
    }

    params.push(topK);
    const limitPlaceholder = `$${params.length}`;

    const sql = `
      SELECT
        ${idCol} AS id,
        ${contentCol} AS content,
        ${sensitivityCol} AS sensitivity,
        ${metadataCol} AS metadata,
        1 - (${embeddingCol} <=> $1::vector) AS score
      FROM ${t.table}
      ${where}
      ORDER BY ${embeddingCol} <=> $1::vector
      LIMIT ${limitPlaceholder}
    `;

    return { sql, params };
  }

  private rowToChunk(row: Record<string, unknown>): Chunk {
    return {
      id: String(row.id),
      content: String(row.content),
      sensitivity: (row.sensitivity as Chunk["sensitivity"]) ?? undefined,
      metadata: (row.metadata as Record<string, unknown>) ?? {},
      score: row.score !== undefined && row.score !== null ? Number(row.score) : undefined,
    };
  }
}
